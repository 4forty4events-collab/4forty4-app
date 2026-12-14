-- Stage 6D — People in experience posts, by consent.
--
-- The distinction this file exists to protect:
--
--   PARTICIPANT      "I was on this outing."  Already a structured relationship
--                    (trip_participants). Nobody needs to be tagged to be a participant,
--                    and being a participant does not put you on anyone's photo.
--
--   TAGGED IN POST   "I consent to being associated with THIS post and its media."
--                    A separate, per-post, opt-IN record. This table.
--
-- Collapsing the two would be the easy mistake: it would mean joining an outing silently
-- consented you to appear in every photo anyone later posted from it.
--
-- ── The consent rule ───────────────────────────────────────────────────────────
-- A tag starts PENDING and is visible to exactly two people: the author who offered it
-- and the person it names. It becomes public only when that person ACCEPTS. A DECLINE is
-- final — the author cannot re-offer it, because a tag you can be asked about repeatedly
-- is not something you can decline.
--
-- ── Who can be tagged ──────────────────────────────────────────────────────────
-- Candidates come from the experience's own roster, not from user search. Tagging is not
-- a people-discovery surface: if it accepted arbitrary uuids it would become one, and the
-- visibility graph built in 20260830120000 would have a hole straight through it.
--
-- ── Blocks (spec §4), and why this shape is the least surprising ──────────────
--   · B cannot tag A, in either direction of the block. Enforced by trigger, not by
--     hiding the button.
--   · PENDING tags between the two are DELETED when a block is placed. A pending tag is
--     a request; leaving a request outstanding across a block is exactly the backdoor
--     this is meant to close. This mirrors block_user() already deleting follow edges.
--   · ACCEPTED tags SURVIVE but become mutually invisible, via the same
--     blocked_user_ids() filter every other table uses. The consent genuinely happened
--     and third parties are not party to the block, so the record is not rewritten —
--     the two people simply stop seeing each other's, which is how trip rosters and
--     trip messages already behave. Deleting them instead would let a later block
--     silently edit the past.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push`. Idempotent: safe to re-run.
--
-- ORDER: requires 20260801120000_experience_posts (posts.trip_id) and
-- 20260829120000_safety_visibility (is_blocked / blocked_user_ids / block_user).

-- ============================================================================
-- 1) WHO MAY TAG ME
-- ============================================================================
alter table public.user_settings add column if not exists allow_tags_from text not null default 'participants';
alter table public.user_settings drop constraint if exists user_settings_allow_tags_check;
alter table public.user_settings add constraint user_settings_allow_tags_check
  check (allow_tags_from in ('everyone', 'participants', 'nobody'));

-- Default is 'participants', not 'everyone'. The safe default is the one that matches how
-- candidates are sourced anyway; 'everyone' exists for people who want to be taggable from
-- posts whose outing they were not on, and 'nobody' removes them from every candidate list.

-- ============================================================================
-- 2) THE TABLE
-- ============================================================================
create table if not exists public.post_tags (
  post_id        uuid not null references public.posts(id) on delete cascade,
  tagged_user_id uuid not null references auth.users(id) on delete cascade,
  tagged_by      uuid not null references auth.users(id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  -- Which photo, when the author wants to be specific. NULL means the post as a whole.
  -- Deliberately an index, not x/y coordinates: the product need here is "who is in this",
  -- and coordinate tagging is a much larger surface that nothing currently asks for.
  photo_index    integer,
  created_at     timestamptz not null default now(),
  responded_at   timestamptz,
  primary key (post_id, tagged_user_id),
  constraint post_tags_not_self check (tagged_user_id <> tagged_by)
);
create index if not exists post_tags_user_status_idx on public.post_tags (tagged_user_id, status, created_at desc);
create index if not exists post_tags_post_idx on public.post_tags (post_id, status);

alter table public.post_tags enable row level security;

-- READ. Three audiences, and no fourth:
--   · the person named — always, so a pending request is visible to decline
--   · the author — always, so they can see and cancel what they offered
--   · everyone else — ACCEPTED tags only
-- All of it subject to the block filter, which is what makes an accepted tag stop being
-- visible between two people who have since blocked each other.
drop policy if exists "post_tags readable" on public.post_tags;
create policy "post_tags readable" on public.post_tags for select using (
  (
    auth.uid() = tagged_user_id
    or auth.uid() = tagged_by
    or status = 'accepted'
  )
  and not (tagged_user_id = any (public.blocked_user_ids()))
  and not (tagged_by = any (public.blocked_user_ids()))
);

-- No client INSERT/UPDATE/DELETE policy at all. Every transition runs through the RPCs
-- below, because each one has a rule attached — consent, finality of a decline, who is a
-- legitimate candidate — and a direct write would be a way around all three.

-- ============================================================================
-- 3) BLOCK GUARD
-- ============================================================================
create or replace function public.guard_block_post_tag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_blocked(new.tagged_by, new.tagged_user_id) then
    raise exception 'This person is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_post_tag_block_guard on public.post_tags;
create trigger trg_post_tag_block_guard before insert or update on public.post_tags
  for each row execute function public.guard_block_post_tag();

-- ============================================================================
-- 4) CANDIDATES — the roster, never a user directory
-- ============================================================================
create or replace function public.taggable_people(p_post uuid)
returns table (id uuid, full_name text, avatar_url text, role text, already text)
language sql stable security definer set search_path = public as $$
  with post as (
    select p.id, p.user_id, p.trip_id from public.posts p
     where p.id = p_post and p.user_id = auth.uid()      -- authors only
  )
  select tp.user_id, pp.full_name, pp.avatar_url, tp.role,
         pt.status                                        -- null when not yet offered
    from post
    join public.trip_participants tp on tp.trip_id = post.trip_id
    left join public.public_profiles pp on pp.id = tp.user_id
    left join public.post_tags pt on pt.post_id = post.id and pt.tagged_user_id = tp.user_id
   where tp.user_id <> auth.uid()
     and not (tp.user_id = any (public.blocked_user_ids()))
     and coalesce(
           (select s.allow_tags_from from public.user_settings s where s.user_id = tp.user_id),
           'participants'
         ) <> 'nobody'
   order by case tp.role when 'owner' then 0 when 'editor' then 1 else 2 end, pp.full_name;
$$;
grant execute on function public.taggable_people(uuid) to authenticated;

-- ============================================================================
-- 5) TRANSITIONS
-- ============================================================================

-- Offer a tag. Author only, roster only, never over a decline.
create or replace function public.tag_person_in_post(
  p_post uuid, p_user uuid, p_photo_index integer default null
) returns text
language plpgsql security definer set search_path = public as $$
declare v_trip uuid; v_author uuid; v_existing text; v_pref text; v_name text;
begin
  select p.user_id, p.trip_id into v_author, v_trip from public.posts p where p.id = p_post;
  if v_author is null then raise exception 'no such post'; end if;
  if v_author <> auth.uid() then raise exception 'not your post'; end if;
  if p_user = auth.uid() then raise exception 'cannot tag yourself'; end if;
  if public.is_blocked(auth.uid(), p_user) then
    raise exception 'This person is unavailable.' using errcode = '42501';
  end if;

  select status into v_existing from public.post_tags
   where post_id = p_post and tagged_user_id = p_user;

  -- A decline is FINAL. Re-offering would make "decline" mean "ask me again", and the
  -- author would be able to outlast the person's answer.
  if v_existing = 'declined' then
    raise exception 'This person declined to be tagged here.' using errcode = '42501';
  end if;
  if v_existing in ('pending', 'accepted') then
    return v_existing;                                    -- idempotent, no second ping
  end if;

  select coalesce(s.allow_tags_from, 'participants') into v_pref
    from public.user_settings s where s.user_id = p_user;
  v_pref := coalesce(v_pref, 'participants');
  if v_pref = 'nobody' then
    raise exception 'This person does not accept tags.' using errcode = '42501';
  end if;
  if v_pref = 'participants' then
    if v_trip is null or not exists (
      select 1 from public.trip_participants tp
       where tp.trip_id = v_trip and tp.user_id = p_user
    ) then
      raise exception 'Only people on this outing can be tagged here.' using errcode = '42501';
    end if;
  end if;

  insert into public.post_tags (post_id, tagged_user_id, tagged_by, photo_index)
  values (p_post, p_user, auth.uid(), p_photo_index);

  select coalesce(full_name, 'Someone') into v_name from public.public_profiles where id = auth.uid();
  perform public.queue_notification(
    p_user, 'tag_request',
    v_name || ' tagged you in an experience',
    'Only you can decide whether this appears on your profile.',
    null, null, 'TagRequests', jsonb_build_object('postId', p_post, 'fromUserId', auth.uid())
  );
  return 'pending';
end $$;
grant execute on function public.tag_person_in_post(uuid, uuid, integer) to authenticated;

-- Accept or decline. The tagged person, and nobody else.
create or replace function public.respond_to_tag(p_post uuid, p_accept boolean)
returns text language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_name text; v_next text;
begin
  select tagged_by into v_author from public.post_tags
   where post_id = p_post and tagged_user_id = auth.uid() and status = 'pending';
  if v_author is null then raise exception 'no pending tag'; end if;

  v_next := case when p_accept then 'accepted' else 'declined' end;
  update public.post_tags
     set status = v_next, responded_at = now()
   where post_id = p_post and tagged_user_id = auth.uid();

  -- Only an acceptance is announced. Telling an author their tag was declined invites
  -- them to ask again out-of-band, which is the social version of the loop the finality
  -- rule above closes in the database.
  if p_accept then
    select coalesce(full_name, 'Someone') into v_name from public.public_profiles where id = auth.uid();
    perform public.queue_notification(
      v_author, 'tag_accepted',
      v_name || ' accepted your tag', null,
      null, null, 'Feed', jsonb_build_object('postId', p_post, 'userId', auth.uid())
    );
  end if;
  return v_next;
end $$;
grant execute on function public.respond_to_tag(uuid, boolean) to authenticated;

-- Remove yourself from a tag you previously accepted. Recorded as 'declined' rather than
-- deleted, so the author cannot simply re-offer it — leaving is as final as refusing.
create or replace function public.untag_self(p_post uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.post_tags
     set status = 'declined', responded_at = now()
   where post_id = p_post and tagged_user_id = auth.uid() and status in ('accepted', 'pending');
  if not found then raise exception 'no tag to remove'; end if;
end $$;
grant execute on function public.untag_self(uuid) to authenticated;

-- The author withdraws. PENDING only: an author may take back an offer, but may not
-- un-accept on someone's behalf — that decision is the tagged person's to reverse.
create or replace function public.cancel_tag(p_post uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_author uuid;
begin
  select user_id into v_author from public.posts where id = p_post;
  if v_author is null or v_author <> auth.uid() then raise exception 'not your post'; end if;
  delete from public.post_tags
   where post_id = p_post and tagged_user_id = p_user and status = 'pending';
end $$;
grant execute on function public.cancel_tag(uuid, uuid) to authenticated;

-- ============================================================================
-- 6) READS
-- ============================================================================

-- The caller's pending tag requests.
create or replace function public.my_pending_tags()
returns table (
  post_id uuid, tagged_by uuid, author_name text, author_avatar text,
  body text, photo_urls text[], place_label text, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select pt.post_id, pt.tagged_by, pp.full_name, pp.avatar_url,
         p.body, p.photo_urls, p.place_label, pt.created_at
    from public.post_tags pt
    join public.posts p on p.id = pt.post_id
    left join public.public_profiles pp on pp.id = pt.tagged_by
   where pt.tagged_user_id = auth.uid()
     and pt.status = 'pending'
     -- This function is SECURITY DEFINER, so it bypasses the posts RLS policy that would
     -- otherwise hide a non-published post. Without this clause a tag offered on a
     -- moderation-hidden post would hand its body and photos to the tagged person. A
     -- request on a hidden post is not actionable anyway, so it simply does not appear.
     and p.status = 'published'
     and not (pt.tagged_by = any (public.blocked_user_ids()))
   order by pt.created_at desc;
$$;
grant execute on function public.my_pending_tags() to authenticated;

-- Accepted tags on a post, for display. Pending ones are deliberately absent: an offer
-- that has not been answered is not an association, and showing it would make the tag
-- public before the consent that is supposed to gate it.
create or replace function public.post_tagged_people(p_post uuid)
returns table (id uuid, full_name text, avatar_url text, photo_index integer)
language sql stable security definer set search_path = public as $$
  select pt.tagged_user_id, pp.full_name, pp.avatar_url, pt.photo_index
    from public.post_tags pt
    left join public.public_profiles pp on pp.id = pt.tagged_user_id
   where pt.post_id = p_post
     and pt.status = 'accepted'
     and not (pt.tagged_user_id = any (public.blocked_user_ids()))
   order by pp.full_name;
$$;
grant execute on function public.post_tagged_people(uuid) to anon, authenticated;

-- Batch form, for a feed. One call for a page of posts instead of one per card: the
-- single-post version above is fine for a detail screen and is an N+1 the moment a list
-- uses it. Returns post_id alongside each person so the client can group.
create or replace function public.posts_tagged_people(p_posts uuid[])
returns table (post_id uuid, id uuid, full_name text, avatar_url text, photo_index integer)
language sql stable security definer set search_path = public as $$
  select pt.post_id, pt.tagged_user_id, pp.full_name, pp.avatar_url, pt.photo_index
    from public.post_tags pt
    left join public.public_profiles pp on pp.id = pt.tagged_user_id
   where pt.post_id = any (coalesce(p_posts, '{}'::uuid[]))
     and pt.status = 'accepted'
     and not (pt.tagged_user_id = any (public.blocked_user_ids()))
   order by pt.post_id, pp.full_name;
$$;
grant execute on function public.posts_tagged_people(uuid[]) to anon, authenticated;

-- ============================================================================
-- 7) BLOCKING CLEARS PENDING TAGS
--
--    block_user() is redefined here rather than edited in 20260829120000, which is
--    already applied: extending it in the migration that introduces the table keeps each
--    file self-describing, and `create or replace` makes the later definition win.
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

  -- Pending tags are outstanding REQUESTS. Leaving one alive across a block would let a
  -- blocked person keep a claim on the other's profile waiting to be answered. Accepted
  -- tags are left alone: the consent really happened, third parties are not party to this
  -- block, and the RLS filter above already makes them invisible to the two people
  -- involved. A block should stop contact, not rewrite history.
  if to_regclass('public.post_tags') is not null then
    delete from public.post_tags
     where status = 'pending'
       and ((tagged_by = auth.uid() and tagged_user_id = p_user)
         or (tagged_by = p_user and tagged_user_id = auth.uid()));
  end if;
end $$;
grant execute on function public.block_user(uuid) to authenticated;

-- ============================================================================
-- 8) NOTIFICATION TYPES
--    Rebuilt as the FULL union — a subset would be rejected by existing rows.
-- ============================================================================
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in (
    'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update',  -- base
    'registration_closing', 'date_approaching', 'feedback_prompt',           -- coordination_engine
    'new_follower',                                                          -- social_graph
    'radar_alert',                                                           -- radar_engine
    'message', 'story_like',                                                 -- stage 4
    'tag_request', 'tag_accepted'                                            -- this migration
  ));
