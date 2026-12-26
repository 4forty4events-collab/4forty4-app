-- Calls for conversations, and cameras. Nothing is switched on here: call_settings decides.
--   Who can ring whom   someone who has written to you or accepted your message request
--   Cameras             granted one person at a time by the server, a few per call, inside a
--                       monthly data allowance below the provider's free 50 GB
--   Also: opening a conversation clears its notification, and an outing's chat can be muted.
begin;

alter table public.call_settings add column if not exists monthly_data_mb integer not null default 40000,
  add column if not exists max_cameras integer not null default 6;
alter table public.call_participants add column if not exists camera boolean not null default false,
  add column if not exists data_mb numeric not null default 0;

-- Private to each person: the others never see who muted the chat.
create table if not exists public.trip_chat_mutes (
  trip_id uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
alter table public.trip_chat_mutes enable row level security;
revoke all on public.trip_chat_mutes from anon, authenticated;
grant select, insert, delete on public.trip_chat_mutes to authenticated;
drop policy if exists "own chat mutes" on public.trip_chat_mutes;
create policy "own chat mutes" on public.trip_chat_mutes for select to authenticated using (user_id = auth.uid());
drop policy if exists "mute own chat" on public.trip_chat_mutes;
create policy "mute own chat" on public.trip_chat_mutes for insert to authenticated with check (user_id = auth.uid() and public.is_trip_participant(trip_id));
drop policy if exists "unmute own chat" on public.trip_chat_mutes;
create policy "unmute own chat" on public.trip_chat_mutes for delete to authenticated using (user_id = auth.uid());

-- 1. Helpers ----------------------------------------------------------------------------
create or replace function public.call_ready(p_me uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.direct_messages where sender_id = p_other and recipient_id = p_me)
      or exists (select 1 from public.message_requests where sender_id = p_me and recipient_id = p_other and status = 'accepted');
$$;
-- Has this person written to me, or accepted my request? Says nothing about blocks or settings.
create or replace function public.can_call(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$ select auth.uid() is not null and public.call_ready(auth.uid(), p_other); $$;

create or replace function public.call_data_used() returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(data_mb), 0) from public.call_participants where invited_at >= date_trunc('month', now());
$$;
-- 'ok', 'off', 'limit' (this month's data) or 'full' (enough cameras in this call already)
create or replace function public.camera_state(p_call uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when not s.video_allowed then 'off' when public.call_data_used() >= s.monthly_data_mb then 'limit'
    when (select count(*) from public.call_participants where call_id = p_call and state = 'joined' and camera and user_id <> p_user) >= s.max_cameras then 'full'
    else 'ok' end from public.call_settings s;
$$;
-- Turning my camera on or off during a call. The room follows through call-token "sync".
create or replace function public.set_call_camera(p_call uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  perform 1 from public.calls where id = p_call for update; -- two people can't take the last place
  if p_on then
    if not public.call_access(p_call) then raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
    v := public.camera_state(p_call, auth.uid());
    if v = 'limit' then raise exception 'VIDEO_LIMIT' using errcode = '53400'; end if;
    if v = 'full' then raise exception 'CAMERAS_FULL' using errcode = '53400'; end if;
    if v <> 'ok' then raise exception 'CALLS_OFF' using errcode = '55000'; end if;
  end if;
  update public.call_participants set camera = coalesce(p_on, false) where call_id = p_call and user_id = auth.uid() and state = 'joined';
end $$;

-- 2. Starting, joining, staying -----------------------------------------------------------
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
    -- Someone who has written to you, or accepted your message request. The caller can see for
    -- themselves whether that has happened, so saying so gives nothing away.
    if p_target is not null and p_target <> v_me and not public.call_ready(v_me, p_target) then raise exception 'CALL_NOT_YET' using errcode = '42501'; end if;
    -- Same answer for every other "no", so a refusal never reveals a block.
    if p_target is null or p_target = v_me or public.is_blocked(v_me, p_target)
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
  if p_video and s.video_allowed and public.call_data_used() >= s.monthly_data_mb then raise exception 'VIDEO_LIMIT' using errcode = '53400'; end if;

  begin
    insert into public.calls (kind, trip_id, group_id, user_a, user_b, video, started_by)
    values (p_kind, case when p_kind = 'outing' then p_target end, case when p_kind = 'group' then p_target end, v_a, v_b, coalesce(p_video, false), v_me) returning id into v_id;
  exception when unique_violation then -- both pressed call at once
    select id into v_id from public.calls where status <> 'ended' and (
      (p_kind = 'direct' and kind = 'direct' and user_a = v_a and user_b = v_b) or (p_kind = 'group' and group_id = p_target) or (p_kind = 'outing' and trip_id = p_target));
    return jsonb_build_object('callId', v_id, 'existing', true);
  end;
  insert into public.call_participants (call_id, user_id, state, joined_at, last_seen_at, camera) values (v_id, v_me, 'joined', now(), now(), coalesce(p_video, false));
  -- In a public outing a stranger mustn't be able to ring everyone: unless an organiser calls,
  -- it opens quietly and people see "Join call" in the outing.
  if p_kind = 'outing' then v_quiet := public.is_trip_public(p_target) and not public.is_trip_editor(p_target, v_me); end if;
  if v_quiet then
    update public.calls set status = 'active', answered_at = now() where id = v_id;
    return jsonb_build_object('callId', v_id, 'existing', false, 'quiet', true);
  end if;
  insert into public.call_participants (call_id, user_id)
  select v_id, u from (
    select p_target as u where p_kind = 'direct' and not exists (select 1 from public.user_mutes m where m.muter_id = p_target and m.muted_id = v_me and m.mode = 'mute')
    union select user_id from public.group_members where p_kind = 'group' and group_id = p_target and not muted
    union select user_id from public.trip_participants where p_kind = 'outing' and trip_id = p_target
      and not exists (select 1 from public.trip_chat_mutes m where m.trip_id = p_target and m.user_id = trip_participants.user_id)) x
   where u <> v_me and not public.is_blocked(v_me, u) and not exists (select 1 from public.user_settings us where us.user_id = u and not us.allow_calls);
  return jsonb_build_object('callId', v_id, 'existing', false);
end $function$;

drop function if exists public.join_call(uuid);
CREATE OR REPLACE FUNCTION public.join_call(p_call uuid, p_camera boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := auth.uid(); c public.calls; v_cam boolean;
begin
  if not public.calls_enabled() then raise exception 'CALLS_OFF' using errcode = '55000'; end if;
  select * into c from public.calls where id = p_call for update;
  if c.id is null or not public.call_eligible(p_call, v_me) then raise exception 'CALL_NOT_AVAILABLE' using errcode = '42501'; end if;
  if c.status = 'ended' or (c.status = 'ringing' and c.ring_until < now()) then raise exception 'CALL_ENDED' using errcode = '55000'; end if;
  if exists (select 1 from public.call_participants p join public.calls o on o.id = p.call_id where p.user_id = v_me and p.state = 'joined' and o.status <> 'ended' and o.id <> p_call) then
    raise exception 'ALREADY_IN_CALL' using errcode = '55000'; end if;
  -- Not said: a video call is answered with video. No room for another camera: join with sound.
  v_cam := coalesce(p_camera, c.video) and public.camera_state(p_call, v_me) = 'ok';
  insert into public.call_participants (call_id, user_id, state, joined_at, last_seen_at, camera) values (p_call, v_me, 'joined', now(), now(), v_cam)
    on conflict (call_id, user_id) do update set state = 'joined', joined_at = now(), left_at = null, last_seen_at = now(), camera = excluded.camera;
  if c.started_by is distinct from v_me then update public.calls set status = 'active', answered_at = coalesce(answered_at, now()) where id = p_call; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.call_heartbeat(p_call uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := auth.uid(); v_status text; v_evict boolean := false; r record; s public.call_settings; v_voices integer; v_cams integer; v_dark boolean := false;
begin
  select * into s from public.call_settings;
  -- Data received since the last check-in, from who else is sending what: about 0.11 MB a second
  -- for a picture between two people, 0.065 in a group (smaller pictures), 0.006 for a voice.
  select count(*), count(*) filter (where camera) into v_voices, v_cams from public.call_participants where call_id = p_call and state = 'joined' and user_id <> v_me;
  update public.call_participants p set seconds = seconds + x.s, last_seen_at = now(),
         data_mb = data_mb + x.s * (v_voices * 0.006 + v_cams * (select case when c.kind = 'direct' then 0.11 else 0.065 end from public.calls c where c.id = p_call))
    from (select least(30, greatest(0, extract(epoch from now() - last_seen_at)::int)) as s from public.call_participants where call_id = p_call and user_id = v_me) x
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
  -- The month's allowance ran out, or video was switched off: cameras go off, the call goes on.
  if not s.video_allowed or public.call_data_used() >= s.monthly_data_mb then
    update public.call_participants set camera = false where call_id = p_call and camera; v_dark := found;
  end if;
  perform public.sweep_calls();
  if exists (select 1 from public.calls c where c.id = p_call and c.kind = 'direct' and c.status = 'active') and v_evict then perform public.finish_call(p_call, 'hung_up'); end if;
  select status into v_status from public.calls where id = p_call;
  return jsonb_build_object('status', v_status, 'evict', v_evict or v_dark, -- either way the room needs a sync
    'camera', exists (select 1 from public.call_participants where call_id = p_call and user_id = v_me and camera),
    'allowed', exists (select 1 from public.call_participants where call_id = p_call and user_id = v_me and state = 'joined'));
end $function$;

-- The time since the last check-in counts too, or a call under 15 seconds costs nothing.
create or replace function public.count_last_seconds() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.seconds := new.seconds + least(30, greatest(0, extract(epoch from now() - old.last_seen_at)::int));
  return new;
end $$;
drop trigger if exists trg_count_last_seconds on public.call_participants;
create trigger trg_count_last_seconds before update of state on public.call_participants
  for each row when (old.state = 'joined' and new.state <> 'joined' and old.last_seen_at is not null) execute function public.count_last_seconds();

-- 3. Reading a conversation clears its notification ----------------------------------------
create or replace function public.dm_read_clears_notice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.notifications set read_at = new.read_at
   where user_id = new.recipient_id and type = 'message' and read_at is null and payload->>'otherUserId' = new.sender_id::text;
  return null;
end $$;
drop trigger if exists trg_dm_read_clears_notice on public.direct_messages;
create trigger trg_dm_read_clears_notice after update of read_at on public.direct_messages
  for each row when (old.read_at is null and new.read_at is not null) execute function public.dm_read_clears_notice();

create or replace function public.trip_read_clears_notice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.notifications set read_at = now()
   where user_id = new.user_id and type = 'trip_message' and read_at is null and payload->>'tripId' = new.trip_id::text;
  return null;
end $$;
drop trigger if exists trg_trip_read_clears_notice on public.trip_chat_reads;
create trigger trg_trip_read_clears_notice after insert or update on public.trip_chat_reads
  for each row execute function public.trip_read_clears_notice();

CREATE OR REPLACE FUNCTION public.notify_trip_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sender text; v_title text; v_text text;
begin
  if new.user_id is null or new.is_ai_response then return null; end if;
  select title into v_title from public.collaborative_trips where id = new.trip_id;
  select coalesce(nullif(btrim(full_name), ''), 'Someone') into v_sender from public.public_profiles where id = new.user_id;
  v_text := v_sender || ': ' || coalesce(left(new.body, 100), '…');
  update public.notifications n set title = v_title, body = v_text, created_at = now(), payload = n.payload || jsonb_build_object('actorId', new.user_id)
    from public.trip_participants p
   where p.trip_id = new.trip_id and p.user_id = n.user_id and p.user_id <> new.user_id and not public.is_blocked(p.user_id, new.user_id)
     and not exists (select 1 from public.trip_chat_mutes m where m.trip_id = new.trip_id and m.user_id = p.user_id)
     and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select p.user_id, 'trip_message', v_title, v_text, 'TripWorkspace', jsonb_build_object('tripId', new.trip_id, 'title', v_title, 'tab', 'chat', 'actorId', new.user_id)
    from public.trip_participants p left join public.user_settings s on s.user_id = p.user_id
   where p.trip_id = new.trip_id and p.user_id <> new.user_id and coalesce(s.notify_outings, true) and not public.is_blocked(p.user_id, new.user_id)
     and not exists (select 1 from public.trip_chat_mutes m where m.trip_id = new.trip_id and m.user_id = p.user_id)
     and not exists (select 1 from public.notifications n where n.user_id = p.user_id and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text);
  return null;
end $function$;

-- 4. Who may run what ---------------------------------------------------------------------
revoke execute on function public.call_ready(uuid, uuid), public.call_data_used(), public.camera_state(uuid, uuid),
  public.dm_read_clears_notice(), public.trip_read_clears_notice(), public.count_last_seconds(), public.notify_trip_message() from public, anon, authenticated;
revoke execute on function public.can_call(uuid), public.set_call_camera(uuid, boolean), public.join_call(uuid, boolean),
  public.start_call(text, uuid, boolean), public.call_heartbeat(uuid) from public, anon;
grant execute on function public.can_call(uuid), public.set_call_camera(uuid, boolean), public.join_call(uuid, boolean),
  public.start_call(text, uuid, boolean), public.call_heartbeat(uuid) to authenticated;
notify pgrst, 'reload schema';

commit;
