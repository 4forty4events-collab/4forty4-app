-- Undoes 20261226200000_calls_everywhere.sql: puts back the functions production had before it.
-- First: redeploy the previous web app and call-token. Chat mutes and camera/data counts are lost;
-- no message, call, outing or person is touched.
begin;
update public.call_settings set video_allowed = false, allowed_kinds = '{outing}';
drop trigger if exists trg_dm_read_clears_notice on public.direct_messages;
drop trigger if exists trg_trip_read_clears_notice on public.trip_chat_reads;
drop trigger if exists trg_count_last_seconds on public.call_participants;
drop function if exists public.join_call(uuid, boolean);

CREATE OR REPLACE FUNCTION public.call_heartbeat(p_call uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;

CREATE OR REPLACE FUNCTION public.join_call(p_call uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;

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
     and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select p.user_id, 'trip_message', v_title, v_text, 'TripWorkspace', jsonb_build_object('tripId', new.trip_id, 'title', v_title, 'tab', 'chat', 'actorId', new.user_id)
    from public.trip_participants p left join public.user_settings s on s.user_id = p.user_id
   where p.trip_id = new.trip_id and p.user_id <> new.user_id and coalesce(s.notify_outings, true) and not public.is_blocked(p.user_id, new.user_id)
     and not exists (select 1 from public.notifications n where n.user_id = p.user_id and n.type = 'trip_message' and n.read_at is null and n.payload->>'tripId' = new.trip_id::text);
  return null;
end $function$
;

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

drop function if exists public.dm_read_clears_notice();
drop function if exists public.trip_read_clears_notice();
drop function if exists public.count_last_seconds();
drop function if exists public.set_call_camera(uuid, boolean);
drop function if exists public.can_call(uuid);
drop function if exists public.camera_state(uuid, uuid);
drop function if exists public.call_data_used();
drop function if exists public.call_ready(uuid, uuid);
drop table if exists public.trip_chat_mutes;
alter table public.call_participants drop column if exists camera, drop column if exists data_mb;
alter table public.call_settings drop column if exists monthly_data_mb, drop column if exists max_cameras;
revoke execute on function public.notify_trip_message() from public, anon, authenticated;
revoke execute on function public.start_call(text, uuid, boolean), public.join_call(uuid), public.call_heartbeat(uuid) from public, anon;
grant execute on function public.start_call(text, uuid, boolean), public.join_call(uuid), public.call_heartbeat(uuid) to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261226200000';
notify pgrst, 'reload schema';
commit;
