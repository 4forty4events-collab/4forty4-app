-- Undoes 20261226160000_join_outings. People who joined stay on their outings. Chat stays
-- closed to people who aren't on the outing: that part was a leak and is not restored.
begin;
drop trigger if exists collaborative_trips_guard_visibility on public.collaborative_trips;
drop trigger if exists collaborative_trips_end_call on public.collaborative_trips;
drop trigger if exists trip_participants_gone on public.trip_participants;
drop trigger if exists trip_participants_notify_joined on public.trip_participants;
drop trigger if exists user_blocks_end_call on public.user_blocks;
drop trigger if exists trip_messages_notify on public.trip_messages;
drop trigger if exists trip_messages_rate on public.trip_messages;
drop policy if exists "trip_messages read" on public.trip_messages;
create policy "trip_messages read" on public.trip_messages for select using (public.is_trip_participant(trip_id) and (user_id is null or not (user_id = any (public.blocked_user_ids()))));
drop policy if exists "calls read own" on public.calls;
create policy "calls read own" on public.calls for select using (public.is_in_call(id));
drop policy if exists "call people read" on public.call_participants;
create policy "call people read" on public.call_participants for select using (public.is_in_call(call_id));
drop function if exists public.create_group_trip(text, text, date, date, boolean);
CREATE OR REPLACE FUNCTION public.list_public_trips(p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, title text, market text, start_date date, end_date date, created_by uuid, created_at timestamp with time zone, item_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select ct.id, ct.title, ct.market, ct.start_date, ct.end_date, ct.created_by, ct.created_at,
         (select count(*) from public.trip_items ti where ti.trip_id = ct.id) as item_count
  from public.collaborative_trips ct
  where ct.is_public
  order by ct.created_at desc
  limit least(greatest(p_limit, 1), 50);
$function$
;
CREATE OR REPLACE FUNCTION public.subscribe_to_trip(p_trip uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_trip_public(p_trip) then raise exception 'Trip is not public.'; end if;
  insert into public.trip_participants (trip_id, user_id, role)
  values (p_trip, auth.uid(), 'viewer')
  on conflict (trip_id, user_id) do nothing;
end $function$
;
CREATE OR REPLACE FUNCTION public.guard_trip_participant_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
begin
  -- Server-side maintenance (no end user) and self-joins pass through.
  if v_actor is null or new.user_id = v_actor then
    return new;
  end if;

  -- Already on the outing: this is ON CONFLICT role handling, not a new invitation.
  if exists (select 1 from public.trip_participants p
              where p.trip_id = new.trip_id and p.user_id = new.user_id) then
    return new;
  end if;

  if public.is_blocked(v_actor, new.user_id) then
    raise exception 'You can''t add this person.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.follows f
                  where f.follower_id = new.user_id and f.following_id = v_actor) then
    raise exception 'You can only add people who follow you.' using errcode = '42501';
  end if;

  return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.create_group_trip(p_title text, p_market text DEFAULT NULL::text, p_start date DEFAULT NULL::date, p_end date DEFAULT NULL::date)
 RETURNS collaborative_trips
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_trip public.collaborative_trips;
begin
  insert into public.collaborative_trips (title, market, start_date, end_date, created_by)
  values (p_title, p_market, p_start, p_end, auth.uid())
  returning * into v_trip;
  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, auth.uid(), 'owner');
  return v_trip;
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
  return case when public.is_in_call(p_call) then 'ok' else 'not_allowed' end;
end $function$
;
CREATE OR REPLACE FUNCTION public.start_call(p_kind text, p_target uuid, p_video boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.sweep_calls()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$
;

drop function if exists public.outing_card(uuid, text), public.join_outing(uuid, text), public.outing_invite(uuid, boolean), public.list_open_outings(text, uuid, integer),
  public.trip_chat_from(uuid), public.can_see_call(uuid), public.recheck_call(uuid), public.outing_state(uuid), public.guard_trip_visibility(), public.trip_participant_gone(),
  public.block_ends_shared_call(), public.outing_ends_call(), public.notify_trip_joined(), public.notify_trip_message(), public.trip_message_rate();
revoke execute on function public.create_group_trip(text, text, date, date), public.start_call(text, uuid, boolean), public.call_token_gate(uuid, text), public.sweep_calls() from public, anon;
grant execute on function public.create_group_trip(text, text, date, date), public.start_call(text, uuid, boolean), public.call_token_gate(uuid, text) to authenticated;
delete from public.notifications where type in ('trip_joined', 'trip_message');
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array['event_reminder','nearby_alert','recommendation','organizer_update','registration_closing','date_approaching','feedback_prompt','new_follower','radar_alert','message','story_like','tag_request','tag_accepted','message_request','trip_invite','birthday','group_message','group_added','call_missed']));
drop table if exists public.trip_invites, public.trip_removed, public.trip_join_log;
drop index if exists public.trips_public_open;
alter table public.trip_participants drop column if exists chat_from;
alter table public.collaborative_trips drop column if exists public_since;
notify pgrst, 'reload schema';
commit;
