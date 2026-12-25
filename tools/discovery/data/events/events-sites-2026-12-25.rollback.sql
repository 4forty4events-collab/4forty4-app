-- Rollback for events-sites-2026-12-25.sql (Nboujiw, 2 departures). Run only with approval.
-- Removes exactly the rows that file inserts, matched by provenance; nothing else.
begin;
delete from public.events
 where source_name = 'nboujiw.com'
   and source_url = 'https://nboujiw.com/fr/events/tamanrasset-tassili-hoggar'
   and start_time in ('2026-12-31T21:00:00Z', '2027-01-15T19:30:00Z');
commit;
