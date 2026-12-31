-- What the server recorded about the latest calls. Reads only; no names, no content.
-- calls.connected_at is set when EITHER phone hears the other, so alone it does not prove both. "BOTH CONNECTED" needs: that mark,
-- time counted for two people, and a "connected" report (sent when the other's sound arrives) from the caller's side and
-- from the answerer's. Reports are anonymous and kept by the hour, so test when nobody else is calling: "calls_that_hour" must be
-- 1 for a clean proof, otherwise read the reports by hand.
with c as (select *, date_trunc('hour', connected_at) as h from public.calls order by started_at desc limit 12),
r as (select c.id, (select count(*) from public.call_participants p where p.call_id = c.id and p.seconds > 0) as people,
        (select count(*) from public.call_timings t where t.hour = c.h and t.outcome = 'connected' and t.role = 'start') as caller_heard,
        (select count(*) from public.call_timings t where t.hour = c.h and t.outcome = 'connected' and t.role = 'answer') as answerer_heard,
        (select count(*) from public.calls o where date_trunc('hour', o.connected_at) = c.h) as same_hour from c)
select c.started_at at time zone 'Africa/Algiers' as started_algiers, c.kind, c.video, c.status, c.end_reason,
       case when c.answered_at is null then 'NOT ANSWERED' when c.connected_at is null then 'ANSWERED, NO SOUND EITHER WAY'
            when r.people >= 2 and r.caller_heard > 0 and r.answerer_heard > 0 then case when r.same_hour = 1 then 'BOTH CONNECTED' else 'LIKELY BOTH: several calls that hour, read the reports' end
            else 'ONE SIDE ONLY' end as verdict,
       c.answered_at - c.started_at as rang, c.connected_at - c.answered_at as to_connect, c.ended_at - c.connected_at as talked,
       r.people as people_with_time, r.caller_heard, r.answerer_heard, r.same_hour as calls_that_hour,
       (select string_agg(p.seconds || ' s, camera ' || p.camera, ' / ') from public.call_participants p where p.call_id = c.id) as each,
       (select string_agg(t.role || ' ' || t.device || ' ' || t.outcome || ' at ' || coalesce(t.stage, '?') || ', ' || coalesce(t.total_ms::text, '?') || ' ms', ' / ' order by t.id)
          from public.call_timings t where t.hour = date_trunc('hour', c.started_at)) as reports
  from c join r using (id) order by c.started_at desc;
