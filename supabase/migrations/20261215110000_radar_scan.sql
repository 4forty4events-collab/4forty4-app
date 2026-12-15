-- Radar, unlocked: an on-demand scan of what is around a point, built on the existing
-- engine (venues.is_radar_eligible, event_in_radar_window, evaluate_radar_proximity).
-- Additive only.

-- 1. radar_scan: everything real within a radius, with distance + bearing for the sonar,
--    and the facts the client needs to say how fresh and how certain each result is.
--    SECURITY INVOKER: it reads through the caller's RLS like any other catalog query.
create or replace function public.radar_scan(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 1500,
  p_limit integer default 80
)
returns table (
  kind text,              -- 'venue' | 'event'
  id uuid,
  name text,
  category text,
  lat double precision,
  lng double precision,
  distance_m double precision,
  bearing_deg double precision,
  rating double precision,
  review_count integer,
  community_rating double precision,
  cover_image_url text,
  hours jsonb,
  price_per_person double precision,
  price_level smallint,
  is_gem boolean,         -- is_radar_eligible: featured / highly rated / hidden-gem tag
  source text,            -- where the row came from (e.g. google_maps_scrape, manual)
  data_as_of timestamptz, -- last time a person or import touched it
  starts_at timestamptz,
  ends_at timestamptz,
  venue_id uuid,
  venue_name text,
  recent_posts integer    -- published moments at this place in the last 3 hours
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with here as (
    select st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography as g,
           least(greatest(coalesce(p_radius_m, 1500), 100), 5000) as r,
           least(greatest(coalesce(p_limit, 80), 1), 150) as lim
  ),
  near_venues as (
    select v.*, st_distance(v.location, h.g) as d,
           degrees(st_azimuth(h.g, v.location)) as b
    from public.venues v, here h
    where v.location is not null
      and coalesce(v.is_stub, false) = false
      and st_dwithin(v.location, h.g, h.r)
  ),
  posts_now as (
    select p.venue_id, count(*)::int as n
    from public.posts p
    where p.status = 'published'
      and p.created_at > now() - interval '3 hours'
      and p.venue_id in (select id from near_venues)
    group by p.venue_id
  ),
  venue_rows as (
    select 'venue'::text as kind, v.id, v.name, v.category,
           v.latitude::double precision, v.longitude::double precision,
           v.d, v.b, v.rating::double precision, v.review_count,
           v.community_rating::double precision, v.cover_image_url, v.hours,
           v.price_per_person::double precision, v.price_level,
           v.is_radar_eligible, v.source,
           coalesce(v.last_curated_at, v.created_at) as data_as_of,
           null::timestamptz as starts_at, null::timestamptz as ends_at,
           v.id as venue_id, v.name as venue_name,
           coalesce(pn.n, 0) as recent_posts
    from near_venues v
    left join posts_now pn on pn.venue_id = v.id
    order by (v.is_radar_eligible)::int desc, coalesce(pn.n, 0) desc, v.d asc
    limit (select lim from here)
  ),
  event_rows as (
    -- Events have no coordinates of their own; they sit at their venue. Only what is on
    -- now or starts within the next 24 hours.
    select 'event'::text, e.id, e.title, e.category,
           v.latitude::double precision, v.longitude::double precision,
           v.d, v.b, null::double precision, null::integer,
           e.community_rating::double precision, coalesce(e.cover_image_url, v.cover_image_url), null::jsonb,
           e.price_per_person::double precision, null::smallint,
           true, 'event', e.created_at,
           e.start_time, e.end_time,
           v.id, v.name, 0
    from public.events e
    join near_venues v on v.id = e.venue_id
    where coalesce(e.end_time, e.start_time + interval '3 hours') >= now()
      and e.start_time <= now() + interval '24 hours'
    order by e.start_time
    limit 40
  )
  select * from event_rows
  union all
  select * from venue_rows;
$$;
grant execute on function public.radar_scan(double precision, double precision, integer, integer) to anon, authenticated;

-- 2. (No server-side OpenStreetMap cache: overpass-api.de bans Supabase's edge IP range,
--    so the OSM supplement is fetched and cached on the device instead.)
drop table if exists public.radar_osm_cache;
