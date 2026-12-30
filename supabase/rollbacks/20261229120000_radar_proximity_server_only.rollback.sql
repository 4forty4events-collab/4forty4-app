-- Puts back the rights as they were on 29 December 2026. This reopens the hole the migration closes.
grant execute on function public.evaluate_radar_proximity(uuid, double precision, double precision, double precision, double precision, interval, integer) to public, anon, authenticated;
