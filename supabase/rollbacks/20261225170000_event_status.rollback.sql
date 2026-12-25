-- Rollback for 20261225170000_event_status.sql. Run only with approval.
-- Data loss: the status and last_verified_at values recorded since the migration.
begin;
alter table public.events drop column if exists last_verified_at;
alter table public.events drop column if exists status;
commit;
