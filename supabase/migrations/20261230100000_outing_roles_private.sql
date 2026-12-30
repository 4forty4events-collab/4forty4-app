-- Second half of 20261230090000. is_trip_editor, trip_role and is_trip_participant take a person's id and answered
-- anyone: who may edit an outing, in what role, who is in it. The originals move to the schema the API does not
-- serve; the access rules that use them follow by themselves, unchanged. In their place:
--   f(outing)          answers about the person asking, as before (the app's assistant and one trigger use it);
--   f(outing, person)  is for the database's own functions and the server only.
begin;
alter function public.is_trip_participant(uuid, uuid) set schema private;
alter function public.is_trip_editor(uuid, uuid) set schema private;
alter function public.trip_role(uuid, uuid) set schema private;

create function public.is_trip_participant(p_trip uuid) returns boolean language sql stable set search_path to 'public' as $$ select private.is_trip_participant(p_trip, auth.uid()) $$;
create function public.is_trip_editor(p_trip uuid) returns boolean language sql stable set search_path to 'public' as $$ select private.is_trip_editor(p_trip, auth.uid()) $$;
create function public.trip_role(p_trip uuid) returns text language sql stable set search_path to 'public' as $$ select private.trip_role(p_trip, auth.uid()) $$;
create function public.is_trip_participant(p_trip uuid, p_user uuid) returns boolean language sql stable set search_path to 'public' as $$ select private.is_trip_participant(p_trip, p_user) $$;
create function public.is_trip_editor(p_trip uuid, p_user uuid) returns boolean language sql stable set search_path to 'public' as $$ select private.is_trip_editor(p_trip, p_user) $$;
create function public.trip_role(p_trip uuid, p_user uuid) returns text language sql stable set search_path to 'public' as $$ select private.trip_role(p_trip, p_user) $$;

revoke all on function public.is_trip_participant(uuid, uuid), public.is_trip_editor(uuid, uuid), public.trip_role(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_trip_participant(uuid, uuid), public.is_trip_editor(uuid, uuid), public.trip_role(uuid, uuid) to service_role;
grant execute on function public.is_trip_participant(uuid), public.is_trip_editor(uuid), public.trip_role(uuid) to anon, authenticated, service_role;
commit;
