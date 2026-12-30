-- Puts the three functions back where they were on 30 December 2026. This reopens what the migration closes.
begin;
drop function public.is_trip_participant(uuid), public.is_trip_editor(uuid), public.trip_role(uuid);
drop function public.is_trip_participant(uuid, uuid), public.is_trip_editor(uuid, uuid), public.trip_role(uuid, uuid);
alter function private.is_trip_participant(uuid, uuid) set schema public;
alter function private.is_trip_editor(uuid, uuid) set schema public;
alter function private.trip_role(uuid, uuid) set schema public;
commit;
