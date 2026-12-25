-- Rollback for 20261226130000_organisers_and_harvest.sql. Run only with approval.
-- Published events stay (with source_url and source_name); the directory, scan history and
-- unpublished finds are lost: export them first if wanted.
begin;
drop function if exists public.publish_finds(uuid[]);
alter table public.events drop column if exists organiser_id;
drop table if exists public.event_finds, public.event_scans, public.organiser_directory;
drop function if exists public.site_key(text);
do $$
declare d text := pg_get_functiondef((select oid from pg_proc where proname = 'recommend_for_user' and pronamespace = 'public'::regnamespace));
begin execute replace(d, ' and v.category is distinct from ''travel''', ''); end $$;
commit;
