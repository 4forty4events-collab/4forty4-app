-- ROLLBACK for 20261216121000. Restores the definition live in production on 2026-12-21.
-- Copies made in the meantime are ordinary outings and stay as they are.
create or replace function public.clone_trip(p_source uuid)
returns public.collaborative_trips language plpgsql security definer set search_path = public as $$
declare v_trip public.collaborative_trips;
begin
  if not exists (
    select 1 from public.collaborative_trips t
    where t.id = p_source and (t.is_public or public.is_trip_participant(t.id, auth.uid()))
  ) then raise exception 'Trip not available to clone.'; end if;

  insert into public.collaborative_trips (title, market, start_date, end_date, created_by)
  select title || ' (copy)', market, start_date, end_date, auth.uid()
  from public.collaborative_trips where id = p_source
  returning * into v_trip;

  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, auth.uid(), 'owner');

  insert into public.trip_items (trip_id, venue_id, event_id, day_date, sort_order, note, added_by)
  select v_trip.id, venue_id, event_id, day_date, sort_order, note, auth.uid()
  from public.trip_items where trip_id = p_source;

  return v_trip;
end $$;
