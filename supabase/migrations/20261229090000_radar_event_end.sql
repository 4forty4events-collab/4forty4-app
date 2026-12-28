-- Radar used its own idea of "over": the start plus three hours when no end is written. An event with
-- only a date starts at 00:00, so it left Radar at 03:00 on its own day; and a cancelled one stayed.
-- Same rule as everywhere else now: events.visible_until. Nothing else in the function changes, no
-- data changes, grants are kept (create or replace).
CREATE OR REPLACE FUNCTION public.radar_scan(p_lat double precision, p_lng double precision, p_radius_m integer DEFAULT 1500, p_limit integer DEFAULT 80)
 RETURNS TABLE(kind text, id uuid, name text, category text, lat double precision, lng double precision, distance_m double precision, bearing_deg double precision, rating double precision, review_count integer, community_rating double precision, cover_image_url text, hours jsonb, price_per_person double precision, price_level smallint, is_gem boolean, source text, data_as_of timestamp with time zone, starts_at timestamp with time zone, ends_at timestamp with time zone, venue_id uuid, venue_name text, recent_posts integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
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
    where e.visible_until > now()
      and coalesce(e.status, 'scheduled') <> 'cancelled'
      and e.start_time <= now() + interval '24 hours'
    order by e.start_time
    limit 40
  )
  select * from event_rows
  union all
  select * from venue_rows;
$function$;
