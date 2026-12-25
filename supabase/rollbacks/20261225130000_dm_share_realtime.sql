-- Rollback for 20261225130000_dm_share_realtime.sql (restores the previous, weaker grants).
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages') then
    alter publication supabase_realtime drop table public.direct_messages;
  end if;
end $$;
drop policy if exists "dm sender delete" on public.direct_messages;
revoke delete on public.direct_messages from authenticated;
grant insert, update on public.direct_messages to authenticated, anon;
alter table public.direct_messages drop column if exists event_id;
alter table public.direct_messages drop column if exists venue_id;
