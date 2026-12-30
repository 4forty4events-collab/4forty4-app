-- evaluate_radar_proximity writes a person's last position and sends them Radar notices. It refused
-- "another user" only when somebody was signed in, and anyone could run it: with the public key alone
-- a stranger could move any person's position and fill their notifications.
-- Only the radar-scan function calls it, as the service role, after reading who is asking from their token.
-- Undo: supabase/rollbacks/20261229120000_radar_proximity_server_only.rollback.sql
revoke all on function public.evaluate_radar_proximity(uuid, double precision, double precision, double precision, double precision, interval, integer) from public, anon, authenticated;
grant execute on function public.evaluate_radar_proximity(uuid, double precision, double precision, double precision, double precision, interval, integer) to service_role;
