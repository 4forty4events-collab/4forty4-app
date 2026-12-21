-- ROLLBACK for 20261216122000. Restores the definition live in production on 2026-12-21.
-- This reopens the gap (any editor can add anyone, in any role). No rows change.
begin;
drop trigger if exists trip_participants_guard_insert on public.trip_participants;
drop function if exists public.guard_trip_participant_insert();
drop trigger if exists trip_participants_guard_identity on public.trip_participants;
drop function if exists public.guard_trip_participant_identity();
create or replace function public.add_trip_participant(p_trip uuid, p_user uuid, p_role text default 'viewer')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_trip_editor(p_trip, auth.uid()) then raise exception 'Not allowed.'; end if;
  if p_role not in ('owner', 'editor', 'viewer') then raise exception 'Bad role.'; end if;
  insert into public.trip_participants (trip_id, user_id, role)
  values (p_trip, p_user, p_role)
  on conflict (trip_id, user_id) do update set role = excluded.role;
end $$;
commit;
