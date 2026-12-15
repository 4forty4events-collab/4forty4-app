-- Fix: the purday-prune-radar cron job called prune_radar_positions(), which RETURNS
-- trigger and so cannot be called directly ("trigger functions can only be called as
-- triggers"; first failed run 2026-12-15 03:17 UTC).
--
-- Adds an ordinary function with the same 7-day cleanup and points the job at it.
-- prune_radar_positions() and trg_prune_radar_positions are left exactly as they are.

create or replace function public.prune_radar_positions_job()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.user_radar_positions where updated_at < now() - interval '7 days';
$$;

-- Only the scheduler (postgres) runs it; no API role needs it.
revoke all on function public.prune_radar_positions_job() from public, anon, authenticated;

do $$
declare v_job bigint;
begin
  select jobid into v_job from cron.job where jobname = 'purday-prune-radar';
  if v_job is not null then
    perform cron.alter_job(v_job, command := 'select public.prune_radar_positions_job();');
  end if;
end $$;
