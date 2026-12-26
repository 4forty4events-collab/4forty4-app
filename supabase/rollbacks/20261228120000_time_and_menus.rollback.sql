-- Rollback for 20261228120000_time_and_menus.sql. Run only with approval. Menus themselves stay.
begin;
drop function if exists public.link_drop(uuid, uuid, uuid);
alter table public.premium_drops drop column if exists venue_id, drop column if exists event_id;
drop trigger if exists venues_keep_old_menu on public.venues; drop function if exists public.keep_old_menu(); drop table if exists public.venue_menu_history; -- export it first
alter table public.venues drop constraint if exists venues_moments_ok;
alter table public.venues drop column if exists moments, drop column if exists menu_source, drop column if exists menu_checked_at, drop column if exists menu_confidence;
drop function if exists public.moments_ok(jsonb);
commit;
