-- What the server recorded about the latest calls. Reads only; no names, no content.
select c.kind, c.video, c.status, c.end_reason, c.started_at, c.answered_at - c.started_at as rang, c.connected_at - c.answered_at as to_connect,
       c.ended_at - c.connected_at as talked, (select count(*) from public.call_participants p where p.call_id = c.id and p.seconds > 0) as people_with_time,
       (select string_agg(p.seconds || ' s, camera ' || p.camera, ' / ') from public.call_participants p where p.call_id = c.id) as each
  from public.calls c order by c.started_at desc limit 12;
