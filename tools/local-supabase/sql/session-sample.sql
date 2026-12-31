-- One look at a two-phone session, for watch-session.mjs. Reads only: no names, no ids, no message text. @SINCE@ is replaced.
with c as (select *, row_number() over (order by started_at) as n from public.calls where started_at >= '@SINCE@'),
d as (select sender_id, recipient_id, sender_id < recipient_id as way, created_at from public.direct_messages where created_at >= '@SINCE@')
select json_build_object('at', clock_timestamp(),
  'calls', coalesce((select json_agg(json_build_object('n', n, 'kind', kind, 'status', status, 'why', end_reason, 'started', started_at, 'answered', answered_at, 'connected', connected_at, 'ended', ended_at,
     'phones', (select json_agg(json_build_object('who', case when p.user_id = c.started_by then 'caller' else 'other' end, 'state', p.state, 'seconds', p.seconds, 'camera', p.camera, 'mb', p.data_mb,
        'silent_s', round(extract(epoch from clock_timestamp() - p.last_seen_at))) order by (p.user_id = c.started_by) desc) from public.call_participants p where p.call_id = c.id)) order by n) from c), '[]'),
  'reports', coalesce((select json_agg(json_build_object('role', role, 'device', device, 'outcome', outcome, 'stage', stage, 'video', video, 'retries', retries, 'mic', mic_ms, 'token', token_ms, 'livekit', livekit_ms, 'audio', audio_ms, 'total', total_ms) order by id)
     from public.call_timings where hour >= date_trunc('hour', timestamptz '@SINCE@')), '[]'),
  'messages', json_build_object('one_way', (select count(*) from d where way), 'other_way', (select count(*) from d where not way), 'pairs', (select count(distinct (least(sender_id, recipient_id), greatest(sender_id, recipient_id))) from d)),
  'joined_by_link', (select count(*) from public.trip_join_log where at >= '@SINCE@'),
  'organiser_told', (select count(*) from public.notifications where type = 'trip_joined' and created_at >= '@SINCE@'),
  'missed_call_notices', (select count(*) from public.notifications where type = 'call_missed' and created_at >= '@SINCE@')) as sample;
