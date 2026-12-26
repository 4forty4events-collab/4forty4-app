-- Outings people can join.
--   Public outing:  anyone signed in may join it from its page. Looking is not joining: chat,
--                   people, money and calls are for people who have joined.
--   Private outing: people come in through an invitation link, or are added by an organiser.
-- A person who joins gets the role 'viewer' (shown as "Going"): they talk, vote, split costs
-- and call; only the organiser and people they choose can change the plan.
begin;

-- 1. What the tables need ---------------------------------------------------------------
alter table public.collaborative_trips add column if not exists public_since timestamptz;
-- Anything written before now was written under the old rules: strangers who join don't get it.
update public.collaborative_trips set public_since = now() where is_public and public_since is null;

-- From when this person may read the chat. Null = all of it (added or invited).
alter table public.trip_participants add column if not exists chat_from timestamptz;

create table if not exists public.trip_invites (
  trip_id    uuid primary key references public.collaborative_trips(id) on delete cascade,
  token      text not null unique check (length(token) = 32),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists public.trip_removed (
  trip_id uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create table if not exists public.trip_join_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists trip_join_log_user on public.trip_join_log (user_id, at);
create index if not exists trips_public_open on public.collaborative_trips (start_date) where is_public;
alter table public.trip_invites enable row level security;
alter table public.trip_removed enable row level security;
alter table public.trip_join_log enable row level security;
-- No policies: only the functions below touch these.
revoke all on public.trip_invites, public.trip_removed, public.trip_join_log from anon, authenticated;

-- 2. Chat is for people on the outing (it was readable by anyone while an outing was public) --
-- Used in a row policy of a Realtime table: anon must keep execute, or live delivery stops.
create or replace function public.trip_chat_from(p_trip uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce(chat_from, '-infinity'::timestamptz) from public.trip_participants
   where trip_id = p_trip and user_id = auth.uid();
$$;
drop policy if exists "trip_messages read" on public.trip_messages;
create policy "trip_messages read" on public.trip_messages for select using (
  created_at >= public.trip_chat_from(trip_id)
  and (user_id is null or not (user_id = any (public.blocked_user_ids()))));

-- 3. Only the organiser decides who can see an outing -----------------------------------
create or replace function public.guard_trip_visibility() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.created_by is distinct from old.created_by then raise exception 'The organiser can''t be changed.' using errcode = '42501'; end if;
    if new.is_public is distinct from old.is_public and public.trip_role(new.id) is distinct from 'owner' then
      raise exception 'Only the organiser can do that.' using errcode = '42501'; end if;
  end if;
  if new.is_public and not old.is_public then new.public_since := now(); else new.public_since := old.public_since; end if;
  return new;
end $$;
drop trigger if exists collaborative_trips_guard_visibility on public.collaborative_trips;
create trigger collaborative_trips_guard_visibility before update on public.collaborative_trips
  for each row execute function public.guard_trip_visibility();

-- 4. Joining ------------------------------------------------------------------------------
create or replace function public.outing_state(p_trip uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when t.status = 'cancelled' then 'cancelled'
              when t.status = 'completed' then 'over'
              when t.status is distinct from 'live' and coalesce(t.end_date, t.start_date) < (now() at time zone 'Africa/Algiers')::date then 'over'
              when (select count(*) from public.trip_participants p where p.trip_id = t.id) >= 200 then 'full'
              else 'open' end
    from public.collaborative_trips t where t.id = p_trip;
$$;

-- What someone who isn't on an outing may see of it. A public outing, or a live invitation.
-- Every "no" that would reveal a block, a removal or a surprise looks like "not found".
create or replace function public.outing_card(p_trip uuid default null, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); t public.collaborative_trips; i public.trip_invites; v_invited boolean := false; v_state text;
begin
  if p_token is not null then
    select * into i from public.trip_invites where token = p_token;
    if i.trip_id is null then return jsonb_build_object('state', 'gone'); end if;
    select * into t from public.collaborative_trips where id = i.trip_id;
    v_invited := true;
  else
    select * into t from public.collaborative_trips where id = p_trip;
  end if;
  if t.id is null then return jsonb_build_object('state', 'gone'); end if;
  if v_me is not null and public.is_trip_participant(t.id, v_me) then return jsonb_build_object('state', 'member', 'id', t.id, 'title', t.title); end if;
  if not v_invited and not t.is_public then return jsonb_build_object('state', 'gone'); end if;
  if v_me is not null and (public.is_blocked(v_me, t.created_by) or (v_invited and public.is_blocked(v_me, i.created_by))
     or (t.is_surprise and t.honoree_id = v_me) or exists (select 1 from public.trip_removed r where r.trip_id = t.id and r.user_id = v_me)) then
    return jsonb_build_object('state', 'gone'); end if;
  if t.is_surprise and v_me is null then return jsonb_build_object('state', 'signin'); end if; -- it may be their surprise
  v_state := public.outing_state(t.id);
  if v_invited and v_state = 'open' and i.expires_at < now() then return jsonb_build_object('state', 'expired'); end if;
  return jsonb_build_object(
    'state', v_state, 'id', t.id, 'title', t.title, 'startDate', t.start_date, 'endDate', t.end_date, 'live', t.status = 'live', 'isPublic', t.is_public,
    'organiser', (select jsonb_build_object('id', p.id, 'name', p.full_name, 'avatarUrl', p.avatar_url) from public.public_profiles p where p.id = t.created_by),
    'people', (select count(*) from public.trip_participants p where p.trip_id = t.id),
    'stops', (select count(*) from public.trip_items x where x.trip_id = t.id),
    'cover', case when t.is_public then (select coalesce(v.cover_image_url, e.cover_image_url) from public.trip_items x left join public.venues v on v.id = x.venue_id
       left join public.events e on e.id = x.event_id where x.trip_id = t.id and coalesce(v.cover_image_url, e.cover_image_url) is not null order by x.day_date nulls last, x.sort_order limit 1) end,
    'plan', case when t.is_public then coalesce((select jsonb_agg(s) from (select jsonb_build_object('kind', case when x.venue_id is not null then 'venue' when x.event_id is not null then 'event' end,
         'id', coalesce(x.venue_id, x.event_id), 'title', coalesce(v.name, e.title, x.custom_place->>'name'), 'time', x.start_time, 'day', x.day_date) as s
       from public.trip_items x left join public.venues v on v.id = x.venue_id left join public.events e on e.id = x.event_id
       where x.trip_id = t.id order by x.day_date nulls last, x.sort_order limit 20) q), '[]'::jsonb) end);
end $$;

create or replace function public.join_outing(p_trip uuid default null, p_token text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_trip uuid := p_trip; t public.collaborative_trips; i public.trip_invites; v_state text;
begin
  if v_me is null then raise exception 'JOIN_SIGN_IN' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('join:' || v_me::text, 0));
  if p_token is not null then
    select * into i from public.trip_invites where token = p_token;
    v_trip := i.trip_id;
  end if;
  select * into t from public.collaborative_trips where id = v_trip for no key update;
  if t.id is null then raise exception 'JOIN_GONE' using errcode = 'P0002'; end if;
  if public.is_trip_participant(t.id, v_me) then return t.id; end if; -- pressed twice, or already in
  if (p_token is null and not t.is_public) or public.is_blocked(v_me, t.created_by) or (i.created_by is not null and public.is_blocked(v_me, i.created_by))
     or (t.is_surprise and t.honoree_id = v_me) or exists (select 1 from public.trip_removed r where r.trip_id = t.id and r.user_id = v_me) then
    raise exception 'JOIN_GONE' using errcode = 'P0002'; end if;
  v_state := public.outing_state(t.id);
  if v_state in ('over', 'cancelled') then raise exception 'JOIN_OVER' using errcode = '55000'; end if;
  if v_state = 'full' then raise exception 'JOIN_FULL' using errcode = '53400'; end if;
  if i.trip_id is not null and i.expires_at < now() then raise exception 'JOIN_EXPIRED' using errcode = '55000'; end if;
  delete from public.trip_join_log where user_id = v_me and at < now() - interval '1 day';
  if (select count(*) from public.trip_join_log where user_id = v_me and at > now() - interval '1 hour') >= 20
     or (select count(*) from public.trip_join_log where user_id = v_me) >= 60 then raise exception 'JOIN_RATE' using errcode = '42901'; end if;
  insert into public.trip_join_log (user_id) values (v_me);
  -- Someone from the public page reads the chat from when the outing opened to the public.
  insert into public.trip_participants (trip_id, user_id, role, chat_from)
  values (t.id, v_me, 'viewer', case when i.trip_id is null then coalesce(t.public_since, now()) end)
  on conflict (trip_id, user_id) do nothing;
  return t.id;
end $$;

-- The name older copies of the app call.
create or replace function public.subscribe_to_trip(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
begin perform public.join_outing(p_trip, null); end $$;

-- The outing's invitation link: made when first asked for, good for 14 days. p_reset makes a
-- new one and the old one stops working at once.
create or replace function public.outing_invite(p_trip uuid, p_reset boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i public.trip_invites;
begin
  if not public.is_trip_editor(p_trip, auth.uid()) then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if public.outing_state(p_trip) in ('over', 'cancelled') then raise exception 'JOIN_OVER' using errcode = '55000'; end if;
  perform 1 from public.collaborative_trips where id = p_trip for no key update;
  select * into i from public.trip_invites where trip_id = p_trip;
  if i.trip_id is null or p_reset or i.expires_at < now() then
    insert into public.trip_invites as x (trip_id, token, created_by, expires_at)
    values (p_trip, replace(gen_random_uuid()::text, '-', ''), auth.uid(), now() + interval '14 days')
    on conflict (trip_id) do update set token = excluded.token, created_by = excluded.created_by, created_at = now(), expires_at = excluded.expires_at
    returning * into i;
  elsif i.expires_at < now() + interval '7 days' then -- still sharing it: keep it alive
    update public.trip_invites set expires_at = now() + interval '14 days' where trip_id = p_trip returning * into i;
  end if;
  return jsonb_build_object('token', i.token, 'expiresAt', i.expires_at);
end $$;

-- Public outings that can still be joined.
create or replace function public.list_open_outings(p_market text default null, p_host uuid default null, p_limit integer default 20)
returns table (id uuid, title text, start_date date, end_date date, live boolean, stops integer, people integer, cover_url text, host_id uuid, host_name text, host_avatar text, joined boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.start_date, t.end_date, t.status = 'live',
         (select count(*) from public.trip_items x where x.trip_id = t.id)::int,
         (select count(*) from public.trip_participants p where p.trip_id = t.id)::int,
         (select coalesce(v.cover_image_url, e.cover_image_url) from public.trip_items x left join public.venues v on v.id = x.venue_id left join public.events e on e.id = x.event_id
           where x.trip_id = t.id and coalesce(v.cover_image_url, e.cover_image_url) is not null order by x.day_date nulls last, x.sort_order limit 1),
         h.id, h.full_name, h.avatar_url, public.is_trip_participant(t.id)
    from public.collaborative_trips t join public.public_profiles h on h.id = t.created_by
   where t.is_public and public.outing_state(t.id) = 'open'
     and (p_market is null or t.market is null or t.market = p_market)
     and (p_host is null or t.created_by = p_host)
     and not (t.created_by = any (public.hidden_user_ids()))
     and not exists (select 1 from public.trip_removed r where r.trip_id = t.id and r.user_id = auth.uid())
   order by (t.status = 'live') desc, t.start_date nulls last, t.created_at desc
   limit least(greatest(p_limit, 1), 50);
$$;

-- Plans to copy: only ones with something in them, and none from people you've blocked.
create or replace function public.list_public_trips(p_limit integer default 20)
returns table (id uuid, title text, market text, start_date date, end_date date, created_by uuid, created_at timestamptz, item_count bigint)
language sql stable security definer set search_path = public as $$
  select ct.id, ct.title, ct.market, ct.start_date, ct.end_date, ct.created_by, ct.created_at, n.c
    from public.collaborative_trips ct cross join lateral (select count(*) c from public.trip_items ti where ti.trip_id = ct.id) n
   where ct.is_public and n.c > 0 and not (ct.created_by = any (public.hidden_user_ids()))
   order by ct.created_at desc limit least(greatest(p_limit, 1), 50);
$$;

-- Creating one says who can join, in the same step.
drop function if exists public.create_group_trip(text, text, date, date);
create or replace function public.create_group_trip(p_title text, p_market text default null, p_start date default null, p_end date default null, p_public boolean default false)
returns public.collaborative_trips language plpgsql security definer set search_path = public as $$
declare v_trip public.collaborative_trips;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.collaborative_trips (title, market, start_date, end_date, created_by, is_public, public_since)
  values (p_title, p_market, p_start, p_end, auth.uid(), coalesce(p_public, false), case when p_public then now() end)
  returning * into v_trip;
  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, auth.uid(), 'owner');
  return v_trip;
end $$;

-- 5. Leaving, being removed, being added back ---------------------------------------------
create or replace function public.guard_trip_participant_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := auth.uid();
begin
  -- Server-side maintenance (no end user) and self-joins (join_outing checks those) pass through.
  if v_actor is null or new.user_id = v_actor then return new; end if;
  -- Already on the outing: this is ON CONFLICT role handling, not a new invitation.
  if exists (select 1 from public.trip_participants p where p.trip_id = new.trip_id and p.user_id = new.user_id) then return new; end if;
  if public.is_blocked(v_actor, new.user_id) then raise exception 'You can''t add this person.' using errcode = '42501'; end if;
  if not exists (select 1 from public.follows f where f.follower_id = new.user_id and f.following_id = v_actor) then
    raise exception 'You can only add people who follow you.' using errcode = '42501'; end if;
  -- Taken off by the organiser: only the organiser brings them back.
  if exists (select 1 from public.trip_removed r where r.trip_id = new.trip_id and r.user_id = new.user_id) then
    if public.trip_role(new.trip_id, v_actor) is distinct from 'owner' then raise exception 'Only the organiser can add this person back.' using errcode = '42501'; end if;
    delete from public.trip_removed where trip_id = new.trip_id and user_id = new.user_id;
  end if;
  return new;
end $$;

-- Puts a call back in line with who may be in it. Clients see the row change and clear the room.
create or replace function public.recheck_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_out boolean := false;
begin
  for r in select user_id from public.call_participants where call_id = p_call and state in ('joined', 'invited') loop
    if not public.call_eligible(p_call, r.user_id) then
      update public.call_participants set state = 'removed', left_at = now() where call_id = p_call and user_id = r.user_id; v_out := true; end if;
  end loop;
  if v_out and not exists (select 1 from public.call_participants where call_id = p_call and state = 'joined') then perform public.finish_call(p_call, 'empty'); end if;
end $$;

create or replace function public.trip_participant_gone() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_call uuid;
begin
  if not exists (select 1 from public.collaborative_trips where id = old.trip_id) then return null; end if; -- the outing itself went
  if auth.uid() is not null and auth.uid() <> old.user_id then
    insert into public.trip_removed (trip_id, user_id) values (old.trip_id, old.user_id) on conflict do nothing; end if;
  delete from public.trip_invites where trip_id = old.trip_id and created_by = old.user_id; -- their link goes with them
  delete from public.trip_presence where trip_id = old.trip_id and user_id = old.user_id;
  for v_call in select id from public.calls where trip_id = old.trip_id and status <> 'ended' loop perform public.recheck_call(v_call); end loop;
  return null;
end $$;
drop trigger if exists trip_participants_gone on public.trip_participants;
create trigger trip_participants_gone after delete on public.trip_participants for each row execute function public.trip_participant_gone();

create or replace function public.block_ends_shared_call() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_call uuid;
begin
  for v_call in select c.id from public.calls c join public.call_participants a on a.call_id = c.id and a.user_id = new.blocker_id
                  join public.call_participants b on b.call_id = c.id and b.user_id = new.blocked_id where c.status <> 'ended' loop
    if (select kind from public.calls where id = v_call) = 'direct' then perform public.finish_call(v_call, 'hung_up'); else perform public.recheck_call(v_call); end if;
  end loop;
  return null;
end $$;
drop trigger if exists user_blocks_end_call on public.user_blocks;
create trigger user_blocks_end_call after insert on public.user_blocks for each row execute function public.block_ends_shared_call();

create or replace function public.outing_ends_call() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_call uuid;
begin
  for v_call in select id from public.calls where trip_id = new.id and status <> 'ended' loop perform public.finish_call(v_call, 'outing_over'); end loop;
  return null;
end $$;
drop trigger if exists collaborative_trips_end_call on public.collaborative_trips;
create trigger collaborative_trips_end_call after update of status on public.collaborative_trips for each row
  when (new.status in ('completed', 'cancelled') and old.status is distinct from new.status) execute function public.outing_ends_call();

-- 6. Calls: everyone on the outing can see and join its call, including people who joined later --
-- In row policies of Realtime tables: anon must keep execute.
create or replace function public.can_see_call(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_in_call(p_call) or exists (select 1 from public.calls c join public.trip_participants t on t.trip_id = c.trip_id and t.user_id = auth.uid()
    where c.id = p_call and c.kind = 'outing' and c.status <> 'ended' and not public.is_blocked(auth.uid(), c.started_by));
$$;
drop policy if exists "calls read own" on public.calls;
create policy "calls read own" on public.calls for select using (public.can_see_call(id));
drop policy if exists "call people read" on public.call_participants;
create policy "call people read" on public.call_participants for select using (public.can_see_call(call_id));

CREATE OR REPLACE FUNCTION public.start_call(p_kind text, p_target uuid, p_video boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := auth.uid(); s public.call_settings; v_id uuid; v_a uuid; v_b uuid; v_used integer; v_quiet boolean := false;
begin
  if v_me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into s from public.call_settings;
  if not s.enabled then raise exception 'CALLS_OFF' using errcode = '55000'; end if;
  perform public.sweep_calls();
  if p_kind = 'direct' then
    v_a := least(v_me, p_target); v_b := greatest(v_me, p_target);
    -- only someone you already talk with, and who takes calls. Same answer for every "no", so
    -- a refusal never reveals a block.
    if p_target is null or p_target = v_me or public.is_blocked(v_me, p_target)
       or not exists (select 1 from public.direct_messages where sender_id = v_me and recipient_id = p_target)
       or not exists (select 1 from public.direct_messages where sender_id = p_target and recipient_id = v_me)
       or exists (select 1 from public.user_settings where user_id = p_target and not allow_calls) then
      raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
    select id into v_id from public.calls where kind = 'direct' and user_a = v_a and user_b = v_b and status <> 'ended';
  elsif p_kind = 'group' then
    if not exists (select 1 from public.group_members where group_id = p_target and user_id = v_me) then raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
    select id into v_id from public.calls where kind = 'group' and group_id = p_target and status <> 'ended';
  elsif p_kind = 'outing' then
    if not public.is_trip_participant(p_target, v_me) or public.outing_over(p_target) then raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
    select id into v_id from public.calls where kind = 'outing' and trip_id = p_target and status <> 'ended';
  else raise exception 'bad kind' using errcode = '22023'; end if;
  if v_id is not null then return jsonb_build_object('callId', v_id, 'existing', true); end if;

  if exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id where p.user_id = v_me and p.state = 'joined' and c.status <> 'ended') then
    raise exception 'ALREADY_IN_CALL' using errcode = '55000'; end if;
  if (select count(*) from public.calls where started_by = v_me and started_at > now() - interval '1 hour') >= 20
     or (p_kind = 'direct' and (select count(*) from public.calls where started_by = v_me and p_target in (user_a, user_b) and started_at > now() - interval '10 minutes' and answered_at is null) >= 3) then
    raise exception 'TOO_MANY_CALLS' using errcode = '42901'; end if;
  select coalesce(sum(seconds), 0) / 60 into v_used from public.call_participants where user_id = v_me and invited_at > now() - interval '24 hours';
  if v_used >= s.user_daily_minutes
     or (select count(*) from public.calls where status <> 'ended') >= s.max_live_calls
     or (select coalesce(sum(seconds), 0) / 60 from public.call_participants where invited_at >= date_trunc('month', now())) >= s.monthly_minutes then
    raise exception 'CALL_LIMIT' using errcode = '53400'; end if;

  begin
    insert into public.calls (kind, trip_id, group_id, user_a, user_b, video, started_by)
    values (p_kind, case when p_kind = 'outing' then p_target end, case when p_kind = 'group' then p_target end, v_a, v_b, coalesce(p_video, false), v_me) returning id into v_id;
  exception when unique_violation then -- both pressed call at once
    select id into v_id from public.calls where status <> 'ended' and (
      (p_kind = 'direct' and kind = 'direct' and user_a = v_a and user_b = v_b) or (p_kind = 'group' and group_id = p_target) or (p_kind = 'outing' and trip_id = p_target));
    return jsonb_build_object('callId', v_id, 'existing', true);
  end;
  insert into public.call_participants (call_id, user_id, state, joined_at, last_seen_at) values (v_id, v_me, 'joined', now(), now());
  -- In a public outing a stranger mustn't be able to ring everyone: unless an organiser calls,
  -- it opens quietly and people see "Join call" in the outing.
  if p_kind = 'outing' then v_quiet := public.is_trip_public(p_target) and not public.is_trip_editor(p_target, v_me); end if;
  if v_quiet then
    update public.calls set status = 'active', answered_at = now() where id = v_id;
    return jsonb_build_object('callId', v_id, 'existing', false, 'quiet', true);
  end if;
  insert into public.call_participants (call_id, user_id)
  select v_id, u from (
    select p_target as u where p_kind = 'direct'
    union select user_id from public.group_members where p_kind = 'group' and group_id = p_target and not muted
    union select user_id from public.trip_participants where p_kind = 'outing' and trip_id = p_target) x
   where u <> v_me and not public.is_blocked(v_me, u) and not exists (select 1 from public.user_settings us where us.user_id = u and not us.allow_calls);
  return jsonb_build_object('callId', v_id, 'existing', false);
end $function$
;
CREATE OR REPLACE FUNCTION public.call_token_gate(p_call uuid, p_kind text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := auth.uid(); v_min integer; v_hour integer;
begin
  if v_me is null or p_kind is null or p_kind not in ('token', 'sync') then return 'not_allowed'; end if;
  -- clearing rooms must still work after calls are switched off
  if p_kind = 'token' and not public.calls_enabled() then return 'off'; end if;
  perform pg_advisory_xact_lock(hashtextextended('call-token:' || v_me::text, 0)); -- parallel requests can't slip past
  delete from public.call_token_requests where user_id = v_me and at < now() - interval '1 hour';
  select count(*) filter (where at > now() - interval '1 minute'), count(*) into v_min, v_hour
    from public.call_token_requests where user_id = v_me and kind = p_kind;
  if v_min >= (case p_kind when 'token' then 10 else 30 end) or v_hour >= (case p_kind when 'token' then 60 else 300 end) then return 'rate'; end if;
  insert into public.call_token_requests (user_id, kind) values (v_me, p_kind);
  if p_kind = 'token' then return case when public.call_access(p_call) then 'ok' else 'not_allowed' end; end if;
  return case when public.can_see_call(p_call) then 'ok' else 'not_allowed' end;
end $function$
;
CREATE OR REPLACE FUNCTION public.sweep_calls()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; n integer := 0; v_wait interval; s public.call_settings;
begin
  select * into s from public.call_settings;
  update public.call_participants p set state = 'left', left_at = p.last_seen_at
    from public.calls c where c.id = p.call_id and c.status <> 'ended' and p.state = 'joined' and p.last_seen_at < now() - interval '45 seconds';
  for r in select c.*, (select count(*) from public.call_participants p where p.call_id = c.id and p.state = 'joined') as here,
             (select max(coalesce(p.left_at, p.last_seen_at)) from public.call_participants p where p.call_id = c.id) as last_move
             from public.calls c where c.status <> 'ended' loop
    -- alone in an outing's call: people may still be on their way in
    v_wait := case when r.kind = 'outing' then interval '10 minutes' else interval '2 minutes' end;
    if not s.enabled then perform public.finish_call(r.id, 'switched_off');
    elsif r.kind = 'outing' and public.outing_over(r.trip_id) then perform public.finish_call(r.id, 'outing_over');
    elsif r.status = 'ringing' and (r.ring_until < now() or r.here = 0) then perform public.finish_call(r.id, case when r.here = 0 then 'cancelled' else 'unanswered' end);
    elsif r.status = 'active' and r.here = 0 then perform public.finish_call(r.id, 'empty');
    elsif r.status = 'active' and r.here = 1 and r.last_move < now() - v_wait and r.answered_at < now() - v_wait
      and not exists (select 1 from public.call_participants p where p.call_id = r.id and p.left_at > now() - v_wait) then perform public.finish_call(r.id, 'empty');
    elsif r.started_at < now() - make_interval(mins => s.max_minutes) then perform public.finish_call(r.id, 'max_duration');
    else continue; end if;
    n := n + 1;
  end loop;
  return n;
end $function$
;

-- 7. Telling people -----------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array['event_reminder','nearby_alert','recommendation','organizer_update','registration_closing','date_approaching','feedback_prompt','new_follower','radar_alert','message','story_like','tag_request','tag_accepted','message_request','trip_invite','birthday','group_message','group_added','call_missed','trip_joined','trip_message']));

-- Someone joined: one unread row per outing for the organiser, not one per person.
create or replace function public.notify_trip_joined() returns trigger
language plpgsql security definer set search_path = public as $$
declare t public.collaborative_trips; v_name text;
begin
  if auth.uid() is distinct from new.user_id or new.role = 'owner' then return null; end if;
  select * into t from public.collaborative_trips where id = new.trip_id;
  if t.created_by is null or t.created_by = new.user_id or public.is_blocked(t.created_by, new.user_id)
     or not coalesce((select s.notify_outings from public.user_settings s where s.user_id = t.created_by), true) then return null; end if;
  select coalesce(nullif(btrim(full_name), ''), 'Someone') into v_name from public.public_profiles where id = new.user_id;
  update public.notifications n set title = v_name || ' and others joined your outing', created_at = now(),
         payload = n.payload || jsonb_build_object('actorId', new.user_id, 'others', coalesce((n.payload->>'others')::int, 0) + 1)
   where n.user_id = t.created_by and n.type = 'trip_joined' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text;
  if not found then
    insert into public.notifications (user_id, type, title, body, route, payload, market)
    values (t.created_by, 'trip_joined', v_name || ' joined your outing', t.title, 'TripWorkspace', jsonb_build_object('tripId', t.id, 'title', t.title, 'actorId', new.user_id), t.market);
  end if;
  return null;
end $$;
drop trigger if exists trip_participants_notify_joined on public.trip_participants;
create trigger trip_participants_notify_joined after insert on public.trip_participants for each row execute function public.notify_trip_joined();

-- A message in the outing: one unread row per outing, refreshed, like group conversations.
create or replace function public.notify_trip_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_sender text; v_title text; v_text text;
begin
  if new.user_id is null or new.is_ai_response then return null; end if;
  select title into v_title from public.collaborative_trips where id = new.trip_id;
  select coalesce(nullif(btrim(full_name), ''), 'Someone') into v_sender from public.public_profiles where id = new.user_id;
  v_text := v_sender || ': ' || coalesce(left(new.body, 100), '…');
  update public.notifications n set title = v_title, body = v_text, created_at = now(), payload = n.payload || jsonb_build_object('actorId', new.user_id)
    from public.trip_participants p
   where p.trip_id = new.trip_id and p.user_id = n.user_id and p.user_id <> new.user_id and not public.is_blocked(p.user_id, new.user_id)
     and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select p.user_id, 'trip_message', v_title, v_text, 'TripWorkspace', jsonb_build_object('tripId', new.trip_id, 'title', v_title, 'tab', 'chat', 'actorId', new.user_id)
    from public.trip_participants p left join public.user_settings s on s.user_id = p.user_id
   where p.trip_id = new.trip_id and p.user_id <> new.user_id and coalesce(s.notify_outings, true) and not public.is_blocked(p.user_id, new.user_id)
     and not exists (select 1 from public.notifications n where n.user_id = p.user_id and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text);
  return null;
end $$;
drop trigger if exists trip_messages_notify on public.trip_messages;
create trigger trip_messages_notify after insert on public.trip_messages for each row execute function public.notify_trip_message();

-- Off the outing: nothing about it left in your notifications.
create or replace function public.clear_trip_invite_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.notifications n where n.user_id = old.user_id and n.type in ('trip_invite', 'trip_message') and n.payload->>'tripId' = old.trip_id::text;
  return null;
end $$;

-- A message every few seconds is a conversation; forty a minute is not.
create or replace function public.trip_message_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not new.is_ai_response and
     (select count(*) from public.trip_messages where user_id = new.user_id and created_at > now() - interval '1 minute') >= 40 then
    raise exception 'TOO_FAST' using errcode = '42901'; end if;
  return new;
end $$;
drop trigger if exists trip_messages_rate on public.trip_messages;
create trigger trip_messages_rate before insert on public.trip_messages for each row execute function public.trip_message_rate();

-- 8. Who may run what. Trigger and helper functions are not for calling. -------------------
revoke execute on function public.guard_trip_visibility(), public.trip_participant_gone(), public.block_ends_shared_call(), public.outing_ends_call(),
  public.notify_trip_joined(), public.notify_trip_message(), public.trip_message_rate(), public.recheck_call(uuid), public.outing_state(uuid) from public, anon, authenticated;
revoke execute on function public.join_outing(uuid, text), public.outing_invite(uuid, boolean), public.subscribe_to_trip(uuid),
  public.create_group_trip(text, text, date, date, boolean), public.start_call(text, uuid, boolean), public.call_token_gate(uuid, text), public.sweep_calls() from public, anon;
grant execute on function public.join_outing(uuid, text), public.outing_invite(uuid, boolean), public.subscribe_to_trip(uuid),
  public.create_group_trip(text, text, date, date, boolean), public.start_call(text, uuid, boolean), public.call_token_gate(uuid, text) to authenticated;
grant execute on function public.outing_card(uuid, text), public.list_open_outings(text, uuid, integer), public.trip_chat_from(uuid), public.can_see_call(uuid) to anon, authenticated;
notify pgrst, 'reload schema';

commit;
