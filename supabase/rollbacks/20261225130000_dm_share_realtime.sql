-- Rollback for 20261225130000_dm_share_realtime.sql.
-- Restores the table-level grants exactly as they were on 2026-12-25 (anon + authenticated held
-- SELECT/INSERT/UPDATE/DELETE/REFERENCES/TRIGGER), EXCEPT TRUNCATE, which is not given back.
-- Deletes no message, request or trip chat. The only data it removes is the place/event link on
-- messages that carried one (venue_id / event_id); the messages themselves stay.
begin;
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages') then
    alter publication supabase_realtime drop table public.direct_messages;
  end if;
end $$;
drop policy if exists "dm sender delete" on public.direct_messages;
revoke insert (sender_id, recipient_id, body, story_id, post_id, venue_id, event_id) on public.direct_messages from authenticated;
revoke update (read_at) on public.direct_messages from authenticated;
grant select, insert, update, delete on public.direct_messages to authenticated, anon;
alter table public.direct_messages drop column if exists event_id;
alter table public.direct_messages drop column if exists venue_id;
delete from supabase_migrations.schema_migrations where version = '20261225130000';
commit;
