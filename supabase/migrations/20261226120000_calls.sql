-- NOT APPLIED to production. Requires 20261225180000_group_conversations.sql.
--
-- Audio and video calls: 1:1, group and outing (docs/live-video-architecture.md).
--   * SWITCHED OFF: call_settings.enabled is false until the owner turns it on. While off,
--     start_call refuses and the app shows no call button.
--   * Clients never write call tables. Every transition is an RPC that works out who may be
--     in the room from the server's own rows (outing roster, group members, the 1:1 pair)
--     and re-checks blocks. Media access is a short-lived token from the call-token function,
--     which asks call_access() each time.
--   * One live call per conversation (unique indexes): two people calling each other at the
--     same moment land in one call.
--   * A call is "live" only while someone's app reports in. sweep_calls() (every minute, and
--     on each start) ends calls that rang out, emptied, went silent or ran too long.
--   * Never recorded.
-- Rollback: supabase/rollbacks/20261226120000_calls.rollback.sql
begin;

create table if not exists public.call_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  max_minutes integer not null default 120,
  user_daily_minutes integer not null default 120,
  max_live_calls integer not null default 20,
  -- below LiveKit's free 5,000, so the app stops before the provider does
  monthly_minutes integer not null default 4500
);
insert into public.call_settings default values on conflict do nothing;

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group', 'outing')),
  trip_id uuid references public.collaborative_trips(id) on delete cascade,
  group_id uuid references public.group_chats(id) on delete cascade,
  user_a uuid references auth.users(id) on delete cascade,
  user_b uuid references auth.users(id) on delete cascade,
  video boolean not null default false,
  started_by uuid references auth.users(id) on delete set null,
  status text not null default 'ringing' check (status in ('ringing', 'active', 'ended')),
  end_reason text check (end_reason in ('hung_up', 'cancelled', 'declined', 'unanswered', 'empty', 'max_duration', 'stale', 'switched_off', 'outing_over')),
  started_at timestamptz not null default now(),
  ring_until timestamptz not null default now() + interval '45 seconds',
  answered_at timestamptz,
  ended_at timestamptz,
  constraint call_target check (
    (kind = 'direct' and user_a < user_b and trip_id is null and group_id is null)
    or (kind = 'group' and group_id is not null and trip_id is null and user_a is null and user_b is null)
    or (kind = 'outing' and trip_id is not null and group_id is null and user_a is null and user_b is null))
);
create unique index if not exists calls_one_direct on public.calls (user_a, user_b) where status <> 'ended' and kind = 'direct';
create unique index if not exists calls_one_group on public.calls (group_id) where status <> 'ended' and kind = 'group';
create unique index if not exists calls_one_outing on public.calls (trip_id) where status <> 'ended' and kind = 'outing';
create index if not exists calls_live on public.calls (status) where status <> 'ended';

create table if not exists public.call_participants (
  call_id uuid not null references public.calls(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  state text not null default 'invited' check (state in ('invited', 'joined', 'left', 'declined', 'removed')),
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  left_at timestamptz,
  last_seen_at timestamptz,
  seconds integer not null default 0,
  primary key (call_id, user_id)
);
create index if not exists call_participants_user on public.call_participants (user_id, invited_at desc);

alter table public.user_settings add column if not exists allow_calls boolean not null default true;

alter table public.call_settings enable row level security;
alter table public.calls enable row level security;
alter table public.call_participants enable row level security;
revoke all on public.call_settings, public.calls, public.call_participants from anon, authenticated;
grant select on public.calls, public.call_participants to authenticated;
grant select on public.calls, public.call_participants to anon; -- RLS returns nothing; avoids empty Realtime pings
grant all on public.call_settings, public.calls, public.call_participants to service_role;

-- Was this person asked to this call? Definer: used by both policies without recursion.
create or replace function public.is_in_call(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.call_participants where call_id = p_call and user_id = auth.uid());
$$;
drop policy if exists "calls read own" on public.calls;
create policy "calls read own" on public.calls for select using (public.is_in_call(id));
drop policy if exists "call people read" on public.call_participants;
create policy "call people read" on public.call_participants for select using (public.is_in_call(call_id));

-- A finished or cancelled outing takes no calls.
create or replace function public.outing_over(p_trip uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status in ('completed', 'cancelled') from public.collaborative_trips where id = p_trip), true);
$$;

-- May this person be in this call right now? The one rule every path uses.
create or replace function public.call_eligible(p_call uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.calls c where c.id = p_call and case c.kind
      when 'direct' then p_user in (c.user_a, c.user_b) and not public.is_blocked(c.user_a, c.user_b)
      when 'group' then exists (select 1 from public.group_members m where m.group_id = c.group_id and m.user_id = p_user)
      else exists (select 1 from public.trip_participants t where t.trip_id = c.trip_id and t.user_id = p_user) and not public.outing_over(c.trip_id) end)
    -- a block means not sharing a room, whichever side it came from; whoever was there first stays
    and not exists (
      select 1 from public.call_participants o
        left join public.call_participants me on me.call_id = o.call_id and me.user_id = p_user
       where o.call_id = p_call and o.user_id <> p_user and o.state = 'joined' and public.is_blocked(p_user, o.user_id)
         and (me.state is distinct from 'joined' or (o.joined_at, o.user_id) < (me.joined_at, me.user_id)));
$$;

create or replace function public.finish_call(p_call uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.calls; v_name text;
begin
  update public.calls set status = 'ended', end_reason = p_reason, ended_at = now() where id = p_call and status <> 'ended' returning * into c;
  if c.id is null then return; end if;
  update public.call_participants set state = 'left', left_at = now() where call_id = p_call and state = 'joined';
  -- Missed: asked, never joined, never said no. One row per call, only for people who take calls.
  select coalesce(full_name, 'Someone') into v_name from public.public_profiles where id = c.started_by;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select p.user_id, 'call_missed', v_name,
         coalesce((select g.name from public.group_chats g where g.id = c.group_id), (select t.title from public.collaborative_trips t where t.id = c.trip_id)),
         case c.kind when 'direct' then 'DmThread' when 'group' then 'GroupThread' else 'TripWorkspace' end,
         case c.kind when 'direct' then jsonb_build_object('otherUserId', c.started_by, 'otherName', v_name)
              when 'group' then jsonb_build_object('groupId', c.group_id, 'actorId', c.started_by)
              else jsonb_build_object('tripId', c.trip_id, 'actorId', c.started_by) end
    from public.call_participants p
   where p.call_id = p_call and p.state = 'invited' and p.user_id <> c.started_by and not public.is_blocked(p.user_id, c.started_by);
end $$;

-- Ends what is no longer real. Cheap: only looks at live calls.
create or replace function public.sweep_calls() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; s public.call_settings;
begin
  select * into s from public.call_settings;
  update public.call_participants p set state = 'left', left_at = p.last_seen_at
    from public.calls c where c.id = p.call_id and c.status <> 'ended' and p.state = 'joined' and p.last_seen_at < now() - interval '45 seconds';
  for r in select c.*, (select count(*) from public.call_participants p where p.call_id = c.id and p.state = 'joined') as here,
             (select max(coalesce(p.left_at, p.last_seen_at)) from public.call_participants p where p.call_id = c.id) as last_move
             from public.calls c where c.status <> 'ended' loop
    if not s.enabled then perform public.finish_call(r.id, 'switched_off');
    elsif r.kind = 'outing' and public.outing_over(r.trip_id) then perform public.finish_call(r.id, 'outing_over');
    elsif r.status = 'ringing' and (r.ring_until < now() or r.here = 0) then perform public.finish_call(r.id, case when r.here = 0 then 'cancelled' else 'unanswered' end);
    elsif r.status = 'active' and r.here = 0 then perform public.finish_call(r.id, 'empty');
    elsif r.status = 'active' and r.here = 1 and r.last_move < now() - interval '2 minutes' and r.answered_at < now() - interval '2 minutes'
      and not exists (select 1 from public.call_participants p where p.call_id = r.id and p.left_at > now() - interval '2 minutes') then perform public.finish_call(r.id, 'empty');
    elsif r.started_at < now() - make_interval(mins => s.max_minutes) then perform public.finish_call(r.id, 'max_duration');
    else continue; end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.start_call(p_kind text, p_target uuid, p_video boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); s public.call_settings; v_id uuid; v_a uuid; v_b uuid; v_used integer;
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
  insert into public.call_participants (call_id, user_id)
  select v_id, u from (
    select p_target as u where p_kind = 'direct'
    union select user_id from public.group_members where p_kind = 'group' and group_id = p_target and not muted
    union select user_id from public.trip_participants where p_kind = 'outing' and trip_id = p_target) x
   where u <> v_me and not public.is_blocked(v_me, u) and not exists (select 1 from public.user_settings us where us.user_id = u and not us.allow_calls);
  return jsonb_build_object('callId', v_id, 'existing', false);
end $$;

create or replace function public.join_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); c public.calls;
begin
  if not public.calls_enabled() then raise exception 'CALLS_OFF' using errcode = '55000'; end if;
  select * into c from public.calls where id = p_call for update;
  if c.id is null or not public.call_eligible(p_call, v_me) then raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
  if c.status = 'ended' or (c.status = 'ringing' and c.ring_until < now()) then raise exception 'CALL_ENDED' using errcode = '55000'; end if;
  if exists (select 1 from public.call_participants p join public.calls o on o.id = p.call_id where p.user_id = v_me and p.state = 'joined' and o.status <> 'ended' and o.id <> p_call) then
    raise exception 'ALREADY_IN_CALL' using errcode = '55000'; end if;
  insert into public.call_participants (call_id, user_id, state, joined_at, last_seen_at) values (p_call, v_me, 'joined', now(), now())
    on conflict (call_id, user_id) do update set state = 'joined', joined_at = now(), left_at = null, last_seen_at = now();
  if c.started_by is distinct from v_me then update public.calls set status = 'active', answered_at = coalesce(answered_at, now()) where id = p_call; end if;
end $$;

create or replace function public.decline_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.call_participants set state = 'declined', left_at = now() where call_id = p_call and user_id = auth.uid() and state = 'invited';
  if not found then return; end if;
  if not exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id where p.call_id = p_call and (p.state = 'invited' or (p.state = 'joined' and p.user_id is distinct from c.started_by))) then
    perform public.finish_call(p_call, 'declined'); end if;
end $$;

-- Hanging up. In a 1:1 it ends the call; the caller hanging up while it rings cancels it.
create or replace function public.leave_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.calls;
begin
  update public.call_participants set state = 'left', left_at = now() where call_id = p_call and user_id = auth.uid() and state = 'joined';
  if not found then return; end if;
  select * into c from public.calls where id = p_call;
  if c.status = 'ringing' then perform public.finish_call(p_call, 'cancelled');
  elsif c.kind = 'direct' then perform public.finish_call(p_call, 'hung_up');
  elsif not exists (select 1 from public.call_participants where call_id = p_call and state = 'joined') then perform public.finish_call(p_call, 'empty'); end if;
end $$;

-- For everyone: group owner/admins, outing owner/editors.
create or replace function public.can_end_call(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.calls c where c.id = p_call and (
    (c.kind = 'group' and exists (select 1 from public.group_members where group_id = c.group_id and user_id = auth.uid() and role in ('owner', 'admin')))
    or (c.kind = 'outing' and public.can_edit_trip(c.trip_id, auth.uid()))));
$$;
create or replace function public.end_call(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_end_call(p_call) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform public.finish_call(p_call, 'hung_up');
end $$;

-- Every 15 s from each app in the call. Measures use, and answers: is this call still on, may
-- I still be in it, and is there someone in the room who should not be (then the caller asks
-- the server to clear the room).
create or replace function public.call_heartbeat(p_call uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_status text; v_evict boolean := false; r record; s public.call_settings;
begin
  select * into s from public.call_settings;
  update public.call_participants set seconds = seconds + least(30, greatest(0, extract(epoch from now() - last_seen_at)::int)), last_seen_at = now()
   where call_id = p_call and user_id = v_me and state = 'joined';
  if not found then
    -- swept while the connection was down: come back if still allowed
    if exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id where p.call_id = p_call and p.user_id = v_me and p.state = 'left' and c.status <> 'ended') and public.call_eligible(p_call, v_me) then
      update public.call_participants set state = 'joined', left_at = null, last_seen_at = now() where call_id = p_call and user_id = v_me;
    else return jsonb_build_object('status', coalesce((select status from public.calls where id = p_call and public.is_in_call(p_call)), 'ended'), 'allowed', false, 'evict', false); end if;
  end if;
  -- the outing ended during the call: end it for everyone, rather than telling each they were removed
  if exists (select 1 from public.calls c where c.id = p_call and c.kind = 'outing' and c.status <> 'ended' and public.outing_over(c.trip_id)) then perform public.finish_call(p_call, 'outing_over'); end if;
  for r in select user_id from public.call_participants where call_id = p_call and state = 'joined' loop
    if not public.call_eligible(p_call, r.user_id) then
      update public.call_participants set state = 'removed', left_at = now() where call_id = p_call and user_id = r.user_id; v_evict := true; end if;
  end loop;
  perform public.sweep_calls();
  if exists (select 1 from public.calls c where c.id = p_call and c.kind = 'direct' and c.status = 'active') and v_evict then perform public.finish_call(p_call, 'hung_up'); end if;
  select status into v_status from public.calls where id = p_call;
  return jsonb_build_object('status', v_status, 'evict', v_evict,
    'allowed', exists (select 1 from public.call_participants where call_id = p_call and user_id = v_me and state = 'joined'));
end $$;

-- Asked by call-token before signing anything.
create or replace function public.call_access(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select enabled from public.call_settings) and public.call_eligible(p_call, auth.uid())
    and exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id where p.call_id = p_call and p.user_id = auth.uid() and p.state = 'joined' and c.status <> 'ended');
$$;
create or replace function public.calls_enabled() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce((select enabled from public.call_settings), false); $$;

-- The gate in front of call-token: counts the request, then answers. Every request counts,
-- refused ones too. Joining needs one token; LiveKit renews it by itself while connected.
create table public.call_token_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('token', 'sync')),
  at timestamptz not null default now()
);
create index call_token_requests_user on public.call_token_requests (user_id, kind, at);
alter table public.call_token_requests enable row level security;
revoke all on public.call_token_requests from anon, authenticated;

create or replace function public.call_token_gate(p_call uuid, p_kind text) returns text
language plpgsql security definer set search_path = public as $$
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
  return case when public.is_in_call(p_call) then 'ok' else 'not_allowed' end;
end $$;
revoke all on function public.call_token_gate(uuid, text), public.outing_over(uuid) from public, anon, authenticated;
grant execute on function public.call_token_gate(uuid, text) to authenticated;

revoke all on function public.finish_call(uuid, text), public.sweep_calls(), public.call_eligible(uuid, uuid) from public, anon, authenticated;
revoke all on function public.start_call(text, uuid, boolean), public.join_call(uuid), public.decline_call(uuid), public.leave_call(uuid), public.end_call(uuid),
  public.can_end_call(uuid), public.call_heartbeat(uuid), public.call_access(uuid), public.calls_enabled() from public, anon;
grant execute on function public.start_call(text, uuid, boolean), public.join_call(uuid), public.decline_call(uuid), public.leave_call(uuid), public.end_call(uuid),
  public.can_end_call(uuid), public.call_heartbeat(uuid), public.call_access(uuid), public.calls_enabled() to authenticated;
grant execute on function public.sweep_calls() to service_role;
-- is_in_call stays callable by every role: row policies use it, and Realtime evaluates those as
-- each subscriber's role. A permission error there stops live delivery for everyone.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite', 'birthday',
  'group_message', 'group_added', 'call_missed'
]::text[]));

alter publication supabase_realtime add table public.calls, public.call_participants;
-- Rings ending on time does not depend on this (every app in a call sweeps too); it covers
-- calls whose apps have all vanished.
select cron.schedule('purday-sweep-calls', '* * * * *', 'select public.sweep_calls()');
commit;
