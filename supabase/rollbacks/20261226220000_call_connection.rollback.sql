-- Undoes 20261226220000_call_connection.sql. First go back to the previous web app (it reads connected_at).
-- Only the measurements and the "really connected" times are lost.
begin;
drop function if exists public.call_connected(uuid);
drop function if exists public.log_call_timing(jsonb);
drop table if exists public.call_timings;
alter table public.calls drop column if exists connected_at;
delete from supabase_migrations.schema_migrations where version = '20261226220000';
notify pgrst, 'reload schema';
commit;
