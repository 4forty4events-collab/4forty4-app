-- Stage 6E — Message requests: the missing rung on the permission ladder.
--
-- ── What the ladder is today ───────────────────────────────────────────────────
-- enforce_explorer_chat() allows a DM when ANY of these hold:
--   1. it opens from a specific experience (post_id / story_id)
--   2. a thread already exists between the two
--   3. the sender has earned at least one explorer credit
-- Otherwise it raises 42501 and the conversation simply cannot begin.
--
-- That leaves one real person with nowhere to go: someone brand new, with no credits and
-- no shared post to reply to, who has a legitimate reason to reach someone. Today they
-- are told to go and earn something first. This migration gives them a way to ASK,
-- without giving them a way to arrive in an inbox uninvited.
--
--   ALLOWED   normal DM, unchanged
--   REQUEST   one message, held outside the inbox until the recipient decides   ← new
--   REFUSED   blocked, opted out, or inside a decline cooldown
--
-- ── How it integrates rather than replaces ─────────────────────────────────────
-- Accepting does NOT create a parallel conversation system. It inserts the held message
-- into `direct_messages` as an ordinary message, at which point rule 2 above (a thread
-- exists) carries the conversation forward on its own. The only change to the existing
-- gate is one additional allow-clause for an accepted request. Everything else — the
-- block guard, the fan-out limit, the notification trigger — applies untouched.
--
-- ── Anti-spam, stated plainly ─────────────────────────────────────────────────
-- The primary key is (sender_id, recipient_id): ONE row per direction, forever. A request
-- cannot be duplicated, and cannot be resurrected by a second insert — a re-request is an
-- UPDATE of the same row, and only from a state that permits it. A decline starts a
-- 30-day cooldown. The existing DM fan-out limit is reused rather than reinvented.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push`. Idempotent: safe to re-run.
--
-- ORDER: requires 20260801130000_explorer_passport (enforce_explorer_chat,
-- explorer_credits) and 20260829120000_safety_visibility (is_blocked, block_user).

-- ============================================================================
-- 1) WHO MAY ASK
-- ============================================================================
alter table public.user_settings add column if not exists allow_requests_from text not null default 'everyone';
alter table public.user_settings drop constraint if exists user_settings_allow_requests_check;
alter table public.user_settings add constraint user_settings_allow_requests_check
  check (allow_requests_from in ('everyone', 'shared', 'nobody'));

-- Default 'everyone' is deliberate and is NOT the same as an open inbox. A request never
-- reaches the inbox, never rings, and dies unanswered by default — so the cost of letting
-- anyone ask is one line in a list the recipient visits when they choose to. 'shared'
-- narrows it to people with real shared history; 'nobody' closes it entirely and returns
-- the account to the pre-existing earned-only behaviour.

-- ============================================================================
-- 2) THE STATE MACHINE
--
--    A row, not a set of booleans. One directed pair, one row, one status:
--      pending  -> accepted   (recipient accepts; the message is delivered)
--      pending  -> declined   (recipient declines; 30-day cooldown before re-asking)
--      pending  -> deleted    (a block removes it entirely — see section 7)
--    accepted and declined are terminal for this row; a later re-request reuses it.
-- ============================================================================
create table if not exists public.message_requests (
  sender_id    uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body         text not null check (length(btrim(body)) between 1 and 500),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at   timestamptz not null default now(),
  responded_at timestamptz,
  primary key (sender_id, recipient_id),
  constraint message_requests_not_self check (sender_id <> recipient_id)
);
create index if not exists message_requests_inbox_idx
  on public.message_requests (recipient_id, status, created_at desc);

alter table public.message_requests enable row level security;

-- Only the two people involved, and never across a block. No third party can enumerate
-- requests: there is no policy that admits anyone else.
drop policy if exists "message_requests participant read" on public.message_requests;
create policy "message_requests participant read" on public.message_requests for select using (
  (auth.uid() = sender_id or auth.uid() = recipient_id)
  and not (sender_id = any (public.blocked_user_ids()))
  and not (recipient_id = any (public.blocked_user_ids()))
);

-- No client write policy at all. Creating, accepting and declining each carry rules —
-- eligibility, the cooldown, and delivery of the held message — that a direct insert or
-- update would bypass entirely.

-- ============================================================================
-- 3) BLOCK GUARD
-- ============================================================================
create or replace function public.guard_block_message_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_blocked(new.sender_id, new.recipient_id) then
    raise exception 'This person is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_message_request_block_guard on public.message_requests;
create trigger trg_message_request_block_guard before insert or update on public.message_requests
  for each row execute function public.guard_block_message_request();

-- ============================================================================
-- 4) SHARED CONTEXT — traceable to a row, or absent
--
--    Never "people you may know". Every string this can return names something both
--    people actually did. When there is nothing true to say, it returns NULL and the UI
--    shows no context line rather than a generic one.
-- ============================================================================
create or replace function public.shared_context_label(p_a uuid, p_b uuid)
returns text language sql stable security definer set search_path = public as $$
  select label from (
    -- 1. The same outing.
    select 1 as rank, 'You were both on ' || t.title as label
      from public.trip_participants ta
      join public.trip_participants tb on tb.trip_id = ta.trip_id
      join public.collaborative_trips t on t.id = ta.trip_id
     where ta.user_id = p_a and tb.user_id = p_b
    union all
    -- 2. The same place, from posts or reviews.
    select 2, 'You have both been to ' || v.name
      from public.venues v
     where exists (select 1 from public.posts p where p.user_id = p_a and p.venue_id = v.id and p.status = 'published')
       and exists (select 1 from public.posts p where p.user_id = p_b and p.venue_id = v.id and p.status = 'published')
    union all
    select 3, 'You both reviewed ' || v.name
      from public.venues v
     where exists (select 1 from public.reviews r where r.user_id = p_a and r.venue_id = v.id and r.status = 'published')
       and exists (select 1 from public.reviews r where r.user_id = p_b and r.venue_id = v.id and r.status = 'published')
    union all
    -- 4. They already follow the person they are writing to.
    select 4, 'They follow you'
      from public.follows f
     where f.follower_id = p_a and f.following_id = p_b
  ) c
  order by rank
  limit 1;
$$;
-- NOT granted to clients. It takes two ARBITRARY user ids, so a direct grant would let
-- any signed-in account probe whether any two strangers shared an outing, a venue or a
-- follow — a relationship-graph enumeration surface reachable one pair at a time. Its only
-- callers are message_permission() and my_message_requests(), both SECURITY DEFINER, which
-- execute as the owner and therefore need no grant at all.
revoke execute on function public.shared_context_label(uuid, uuid) from public, anon, authenticated;

-- ============================================================================
-- 5) THE LADDER, AS ONE ANSWER
--
--    The client asks once and renders the right affordance. The server still enforces
--    every rule on write — this exists so the UI does not have to guess, not so the UI
--    can be trusted.
--      allowed  → a normal composer
--      request  → "Send a message request"
--      refused  → no path, with a reason worth showing
-- ============================================================================
create or replace function public.message_permission(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_pref text; v_status text; v_responded timestamptz; v_ctx text;
begin
  if p_user is null or p_user = auth.uid() then
    return jsonb_build_object('state', 'refused', 'reason', 'self');
  end if;
  if public.is_blocked(auth.uid(), p_user) then
    -- Deliberately indistinguishable from any other unavailability: the reason must not
    -- tell the sender they were blocked.
    return jsonb_build_object('state', 'refused', 'reason', 'unavailable');
  end if;

  -- ALLOWED — the existing rules, unchanged.
  if exists (
    select 1 from public.direct_messages m
     where (m.sender_id = auth.uid() and m.recipient_id = p_user)
        or (m.sender_id = p_user and m.recipient_id = auth.uid())
  ) then
    return jsonb_build_object('state', 'allowed', 'reason', 'thread');
  end if;
  if exists (
    select 1 from public.message_requests r
     where r.status = 'accepted'
       and ((r.sender_id = auth.uid() and r.recipient_id = p_user)
         or (r.sender_id = p_user and r.recipient_id = auth.uid()))
  ) then
    return jsonb_build_object('state', 'allowed', 'reason', 'accepted_request');
  end if;
  if public.explorer_credits(auth.uid()) >= 1 then
    return jsonb_build_object('state', 'allowed', 'reason', 'earned');
  end if;

  -- REQUEST or REFUSED.
  select coalesce(s.allow_requests_from, 'everyone') into v_pref
    from public.user_settings s where s.user_id = p_user;
  v_pref := coalesce(v_pref, 'everyone');

  v_ctx := public.shared_context_label(auth.uid(), p_user);

  if v_pref = 'nobody' then
    return jsonb_build_object('state', 'refused', 'reason', 'not_accepting');
  end if;
  if v_pref = 'shared' and v_ctx is null then
    return jsonb_build_object('state', 'refused', 'reason', 'no_shared_context');
  end if;

  select r.status, r.responded_at into v_status, v_responded
    from public.message_requests r
   where r.sender_id = auth.uid() and r.recipient_id = p_user;

  if v_status = 'pending' then
    return jsonb_build_object('state', 'refused', 'reason', 'already_requested');
  end if;
  if v_status = 'declined' and v_responded > now() - interval '30 days' then
    -- The cooldown reason is intentionally vague for the same reason a block is.
    return jsonb_build_object('state', 'refused', 'reason', 'unavailable');
  end if;

  return jsonb_build_object('state', 'request', 'reason', 'may_request', 'context', v_ctx);
end $$;
grant execute on function public.message_permission(uuid) to authenticated;

-- ============================================================================
-- 6) TRANSITIONS
-- ============================================================================

create or replace function public.send_message_request(p_user uuid, p_body text)
returns text language plpgsql security definer set search_path = public as $$
declare v_perm jsonb; v_recent int; v_name text; v_restricted boolean;
begin
  v_perm := public.message_permission(p_user);
  if v_perm->>'state' <> 'request' then
    raise exception 'You cannot send a request to this person right now.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_body, ''))) = 0 then
    raise exception 'A request needs a message.';
  end if;

  -- Reuse the DM fan-out shape rather than inventing a second limiter: requests are the
  -- cheapest thing to spray, so they get a tighter ceiling than conversations do.
  select count(*)::int into v_recent
    from public.message_requests r
   where r.sender_id = auth.uid() and r.created_at > now() - interval '24 hours';
  if v_recent >= 5 then
    raise exception 'You have sent too many requests today. Try again tomorrow.' using errcode = '42901';
  end if;

  insert into public.message_requests (sender_id, recipient_id, body, status, created_at, responded_at)
  values (auth.uid(), p_user, left(btrim(p_body), 500), 'pending', now(), null)
  on conflict (sender_id, recipient_id) do update
    set body = excluded.body, status = 'pending', created_at = now(), responded_at = null;

  -- RESTRICT, honoured rather than flattened into a block. A restricted person may still
  -- reach you — that is exactly what separates restrict from block — but they do so
  -- silently: the request is filed and waits to be found, and nothing rings.
  select public.is_restricted_by(p_user, auth.uid()) into v_restricted;

  if not coalesce(v_restricted, false) then
    select coalesce(full_name, 'Someone') into v_name from public.public_profiles where id = auth.uid();
    -- The message body is deliberately NOT in the notification: it surfaces on lock
    -- screens, and an unaccepted request must not be able to put text there.
    perform public.queue_notification(
      p_user, 'message_request',
      v_name || ' sent you a message request', 'Open your requests to read it.',
      null, null, 'MessageRequests', jsonb_build_object('fromUserId', auth.uid())
    );
  end if;
  return 'pending';
end $$;
grant execute on function public.send_message_request(uuid, text) to authenticated;

-- Accept: deliver the held message as an ordinary DM. From here the existing "a thread
-- exists" rule carries the conversation, so no parallel messaging system is created.
create or replace function public.respond_to_message_request(p_sender uuid, p_accept boolean)
returns text language plpgsql security definer set search_path = public as $$
declare v_body text;
begin
  select body into v_body from public.message_requests
   where sender_id = p_sender and recipient_id = auth.uid() and status = 'pending';
  if v_body is null then raise exception 'no pending request'; end if;

  update public.message_requests
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where sender_id = p_sender and recipient_id = auth.uid();

  if p_accept then
    -- Delivering the held message would otherwise fire notify_direct_message and tell the
    -- ACCEPTER they have a new message — about the message they just chose to accept, and
    -- were already reading. Suppressed with the same set_config pattern the verified-write
    -- guard uses, so the notification trigger stays untouched for every other path.
    perform set_config('purday.suppress_dm_notify', 'on', true);
    -- Allowed by the new clause in enforce_explorer_chat: the request is now accepted.
    insert into public.direct_messages (sender_id, recipient_id, body)
    values (p_sender, auth.uid(), v_body);
    perform set_config('purday.suppress_dm_notify', 'off', true);
  end if;

  -- The request has been answered either way, so its notification is no longer actionable.
  -- Leaving it unread is exactly the badge-that-cannot-be-cleared problem found earlier,
  -- in a different costume.
  update public.notifications
     set read_at = coalesce(read_at, now())
   where user_id = auth.uid()
     and type = 'message_request'
     and payload->>'fromUserId' = p_sender::text
     and read_at is null;

  -- A decline is silent. Telling someone their request was refused invites them to try
  -- again by another route, which is the social version of the cooldown this enforces.
  return case when p_accept then 'accepted' else 'declined' end;
end $$;
grant execute on function public.respond_to_message_request(uuid, boolean) to authenticated;

-- ============================================================================
-- 6b) THE DM NOTIFIER LEARNS ONE EXCEPTION
--
--     Restated in full from 20260721140000_story_engagement_dm; the only change is the
--     opt-out clause. Every ordinary message still notifies exactly as before.
-- ============================================================================
create or replace function public.notify_direct_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_sender text;
begin
  -- A trusted server-side write that has already been surfaced to the recipient another
  -- way. Only respond_to_message_request sets this, and only for the single insert that
  -- delivers an accepted request.
  if coalesce(current_setting('purday.suppress_dm_notify', true), '') = 'on' then
    return null;
  end if;
  select coalesce(full_name, 'Someone') into v_sender from public.public_profiles where id = new.sender_id;
  insert into public.notifications (user_id, type, title, body, route, payload)
  values (new.recipient_id, 'message', v_sender || ' sent you a message', left(new.body, 120),
          'DmThread', jsonb_build_object('otherUserId', new.sender_id, 'otherName', v_sender));
  return null;
end $$;

-- ============================================================================
-- 7) THE GATE LEARNS ABOUT ACCEPTED REQUESTS
--    Restated in full — the three existing clauses are unchanged; clause 3 is new.
-- ============================================================================
create or replace function public.enforce_explorer_chat() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 1. Started from a specific experience — the intended path.
  if new.post_id is not null or new.story_id is not null then
    return new;
  end if;

  -- 2. A thread already exists between these two, in either direction.
  if exists (
    select 1 from public.direct_messages m
     where (m.sender_id = new.sender_id and m.recipient_id = new.recipient_id)
        or (m.sender_id = new.recipient_id and m.recipient_id = new.sender_id)
  ) then
    return new;
  end if;

  -- 3. NEW: a message request between them was accepted. This is what lets the held
  --    message land, and it is the whole integration point — accepting a request grants
  --    exactly the same permission a conversation would have had.
  if to_regclass('public.message_requests') is not null and exists (
    select 1 from public.message_requests r
     where r.status = 'accepted'
       and ((r.sender_id = new.sender_id and r.recipient_id = new.recipient_id)
         or (r.sender_id = new.recipient_id and r.recipient_id = new.sender_id))
  ) then
    return new;
  end if;

  -- 4. A cold open must be earned.
  if public.explorer_credits(new.sender_id) < 1 then
    raise exception 'Explorer Chat is locked — share a verified experience or complete an outing first'
      using errcode = '42501';
  end if;

  return new;
end $$;

-- ============================================================================
-- 8) BLOCKING INVALIDATES PENDING REQUESTS
--    block_user() restated again; the message-request clause is the only addition.
-- ============================================================================
create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then raise exception 'cannot block yourself'; end if;

  insert into public.user_blocks (blocker_id, blocked_id)
  values (auth.uid(), p_user)
  on conflict do nothing;

  delete from public.follows
   where (follower_id = auth.uid() and following_id = p_user)
      or (follower_id = p_user and following_id = auth.uid());

  delete from public.user_mutes
   where (muter_id = auth.uid() and muted_id = p_user)
      or (muter_id = p_user and muted_id = auth.uid());

  if to_regclass('public.post_tags') is not null then
    delete from public.post_tags
     where status = 'pending'
       and ((tagged_by = auth.uid() and tagged_user_id = p_user)
         or (tagged_by = p_user and tagged_user_id = auth.uid()));
  end if;

  -- Pending requests are DELETED, not marked. A pending request is an unanswered
  -- question; leaving one alive across a block keeps a blocked person waiting in an
  -- inbox. Deleting also means that unblocking later genuinely re-opens the door rather
  -- than leaving a permanent terminal state behind — unblocking is a deliberate act, and
  -- it should restore the same position both people started from.
  --
  -- ACCEPTED requests are left alone: a real conversation followed, and the DM read
  -- policy already hides that thread from both sides while the block stands.
  if to_regclass('public.message_requests') is not null then
    delete from public.message_requests
     where status = 'pending'
       and ((sender_id = auth.uid() and recipient_id = p_user)
         or (sender_id = p_user and recipient_id = auth.uid()));
  end if;
end $$;
grant execute on function public.block_user(uuid) to authenticated;

-- ============================================================================
-- 9) READS — the list and its badge, from ONE definition
-- ============================================================================
create or replace function public.my_message_requests()
returns table (
  sender_id uuid, sender_name text, sender_avatar text, sender_trust text,
  body text, context text, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select r.sender_id, pp.full_name, pp.avatar_url, pp.trust_tier,
         r.body,
         public.shared_context_label(r.sender_id, auth.uid()),
         r.created_at
    from public.message_requests r
    left join public.public_profiles pp on pp.id = r.sender_id
   where r.recipient_id = auth.uid()
     and r.status = 'pending'
     and not (r.sender_id = any (public.blocked_user_ids()))
   order by r.created_at desc;
$$;
grant execute on function public.my_message_requests() to authenticated;

-- The badge counts the SAME ROWS the list renders, by calling it. This cannot drift the
-- way the notification badge did — where a server-side count and a client-side filter
-- disagreed and left a badge that could never be cleared. One definition, two readers.
create or replace function public.message_request_count()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from public.my_message_requests();
$$;
grant execute on function public.message_request_count() to authenticated;

-- ============================================================================
-- 9b) HARDENING AN ALREADY-LIVE GRANT
--
--     is_blocked(a, b) shipped in 20260829120000 granted to `authenticated`, and takes two
--     arbitrary user ids. That lets any signed-in account test whether ANY two people have
--     blocked each other — including pairs it has nothing to do with. Nothing in the client
--     calls it (the app uses relationship_with(), which is scoped to the caller), and every
--     server-side caller is a SECURITY DEFINER trigger or function that runs as the owner.
--
--     Deliberately NOT revoked, because RLS policies evaluate as the CALLING role and would
--     break without EXECUTE:
--       · blocked_user_ids()  — referenced by 22 SELECT policies
--       · is_restricted_by()  — referenced by the post_comments policy
--     Revoking either of those would make ordinary reads fail.
revoke execute on function public.is_blocked(uuid, uuid) from public, anon, authenticated;

-- ============================================================================
-- 10) NOTIFICATION TYPE
-- ============================================================================
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update',
    'registration_closing', 'date_approaching', 'feedback_prompt',
    'new_follower', 'radar_alert', 'message', 'story_like',
    'tag_request', 'tag_accepted',                                          -- post_tags
    'message_request'                                                        -- this migration
  ));
