-- "Try this day" / Clone: copy the route people actually saw.
--
-- clone_trip copied only (venue_id, event_id, day_date, sort_order, note). So:
--   * A stop added as a custom place (venue_id and event_id null, custom_place set)
--     was copied with all three null, violating trip_items_one_target: cloning ANY
--     outing with a custom stop failed outright.
--   * Start times, durations, stop roles and per-stop cost estimates were dropped, so
--     a day shown in the Feed as 15:00 / 17:00 / 19:00 became an untimed list.
--   * Dates were copied verbatim, so copying a day from last month produced an outing
--     already in the past (listed under "Past" the moment it was created).
--
-- Now:
--   * Copies venue_id, event_id, custom_place, start_time, duration_mins, role,
--     est_cost, note and order. Live-mode fields (state, arrived_at, completed_at,
--     checkin_verified) are NOT copied: the copy starts fresh as upcoming.
--   * If the source starts before today (Algiers time), every date shifts by the same
--     number of days so the copy starts today, keeping the day-to-day spacing. A source
--     that is today or later keeps its dates. Undated outings stay undated.
--   * Access rule unchanged: public outings, or ones you're on.
--   * Self-add as owner unchanged (passes the new invite guard as a self-add).
--
-- Data: replaces one function; no existing rows are read differently or changed.

create or replace function public.clone_trip(p_source uuid)
returns public.collaborative_trips
language plpgsql security definer set search_path = public as $$
declare
  v_trip  public.collaborative_trips;
  v_src   public.collaborative_trips;
  v_today date := (now() at time zone 'Africa/Algiers')::date;
  v_shift integer := 0;
begin
  select * into v_src from public.collaborative_trips t
   where t.id = p_source and (t.is_public or public.is_trip_participant(t.id, auth.uid()));
  if not found then raise exception 'Trip not available to clone.'; end if;

  if v_src.start_date is not null and v_src.start_date < v_today then
    v_shift := v_today - v_src.start_date;
  end if;

  insert into public.collaborative_trips (title, market, start_date, end_date, created_by)
  values (v_src.title || ' (copy)', v_src.market,
          v_src.start_date + v_shift, v_src.end_date + v_shift, auth.uid())
  returning * into v_trip;

  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, auth.uid(), 'owner');

  insert into public.trip_items
    (trip_id, venue_id, event_id, custom_place, day_date, start_time, duration_mins,
     role, est_cost, sort_order, note, added_by)
  select v_trip.id, i.venue_id, i.event_id, i.custom_place, i.day_date + v_shift, i.start_time,
         i.duration_mins, i.role, i.est_cost, i.sort_order, i.note, auth.uid()
    from public.trip_items i
   where i.trip_id = p_source;

  return v_trip;
end $$;
