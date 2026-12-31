-- What a place offers, beyond its category: a garden, the sea, a museum's art, something to do together.
-- The planner (lib/occasion) builds a day from these. Same rule as before for venues.moments: every fact
-- names the source that says so and the day it was read. Only the list of allowed facts grows; no row changes.
-- Rollback: run the function again from 20261228120000_time_and_menus.sql, after removing rows that use the new keys.
create or replace function public.moments_ok(m jsonb) returns boolean language sql immutable set search_path = public as $$
  select m is null or (jsonb_typeof(m) = 'object' and not exists (
    select 1 from jsonb_object_keys(m) k where k <> 'why' and (k not in ('kind', 'rooftop', 'view', 'live_music', 'lit', 'setting', 'best', 'breakfast', 'late_food',
        'garden', 'sea', 'nature', 'historic', 'art', 'show', 'play', 'make', 'kids', 'walk', 'notable', 'local_food', 'terrace')
      or not exists (select 1 from jsonb_array_elements(coalesce(m -> 'why', '[]')) w where w ->> 'field' = k and coalesce(w ->> 'from', '') <> '' and coalesce(w ->> 'on', '') ~ '^\d{4}-\d\d-\d\d$')))) $$;
