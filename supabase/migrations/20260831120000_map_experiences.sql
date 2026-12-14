-- Stage 6C — Experiences on the map.
--
-- The map answered "what places are around me?". This makes it answer "what is HAPPENING
-- around me?" without becoming a second, weaker copy of Discover's rules.
--
-- Three layers, all positioned at VENUE coordinates:
--
--   live_outing      a public (or your own) outing currently under way, placed at the
--                    stop it is actually at right now
--   upcoming_outing  a public (or your own) outing starting within the window, placed at
--                    its first stop
--   live_spot        a venue with recent present-tense posts, AGGREGATED to a count
--
-- ── The privacy line, stated once ───────────────────────────────────────────────
-- Every coordinate returned here belongs to a VENUE, never to a person. Purday stores no
-- shareable user position at all: `trip_presence` holds a state word with no location
-- column, and `user_radar_positions` is own-rows-only and never read across users. A
-- live_spot marker says "three people are posting from this bar", never who or where they
-- are standing. That is why the third layer is a COUNT rather than rows — one live post
-- per marker would turn the map into a people-tracker, which is a different product.
--
-- ── Why this cannot become a bypass (spec §7, §11) ─────────────────────────────
-- Visibility reuses the exact predicates the rest of the app uses:
--   · outings   `is_public or is_trip_participant(id)` — the collaborative_trips RLS rule,
--               restated because this function is SECURITY DEFINER and therefore skips RLS
--   · people    `not (author = any (hidden_user_ids()))` — the same blocks-and-mutes set
--               the feed, Live Pulse and blueprints filter on
-- If an outing is hidden from you in Discover it is hidden here, because both ask the same
-- question of the same function.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push`. Idempotent: safe to re-run.
--
-- ORDER: requires 20260802120000_live_outing (trip_items.state, trip status vocabulary)
-- and 20260829120000_safety_visibility (hidden_user_ids).

-- ============================================================================
-- 1) THE VIEWPORT QUERY
--
--    Takes the map's current bounding box, not a radius around the user: panning the map
--    must query where you are LOOKING, which is the whole point of a viewport query. The
--    `&&` operator is bounding-box overlap on geography and is served by the existing
--    idx_venues_location GiST index, so this is an index scan rather than a table scan —
--    the client never downloads everything to filter locally.
-- ============================================================================

create or replace function public.map_experiences(
  p_min_lat    double precision,
  p_min_lng    double precision,
  p_max_lat    double precision,
  p_max_lng    double precision,
  p_market     text default null,
  p_limit      integer default 60,
  p_window_mins integer default 180,
  p_upcoming_days integer default 14,
  -- The map's own category chips. Passing null means "everything"; passing a category
  -- filters the experience layers the same way it already filters the venue layer, so the
  -- two layers cannot disagree about what the chip means.
  p_category   text default null
)
returns table (
  kind              text,
  id                uuid,
  title             text,
  category          text,
  lat               double precision,
  lng               double precision,
  place_name        text,
  place_id          uuid,
  starts_at         timestamptz,
  status            text,
  participant_count integer,
  live_count        integer,
  host_name         text,
  host_avatar       text,
  cover_url         text
)
language sql stable security definer set search_path = public, extensions as $$
  with box as (
    select st_makeenvelope(
             least(p_min_lng, p_max_lng), least(p_min_lat, p_max_lat),
             greatest(p_min_lng, p_max_lng), greatest(p_min_lat, p_max_lat),
             4326
           )::geography as g
  ),

  -- What the caller actually explores, derived from their own posts exactly as
  -- explorer_passport does. Used only to ORDER upcoming outings, never to filter them:
  -- an interest signal should surface things sooner, not hide the rest of the map.
  my_categories as (
    select v.category, count(*) as n
      from public.posts p
      join public.venues v on v.id = p.venue_id
     where p.user_id = auth.uid() and p.status = 'published' and v.category is not null
     group by v.category
  ),

  -- Outings the caller is allowed to see at all. One definition, used by both outing
  -- layers, so "live" and "upcoming" can never disagree about visibility.
  visible_trips as (
    select t.*
      from public.collaborative_trips t
     where (t.is_public or public.is_trip_participant(t.id))
       and t.status <> 'cancelled'
       and (t.created_by is null or not (t.created_by = any (public.hidden_user_ids())))
       and (p_market is null or t.market = p_market or t.market is null)
  ),

  -- Where an outing IS. A live outing is placed at the stop it is currently at; anything
  -- else at its first stop. Only stops that resolve to a located venue can be mapped —
  -- an event borrows its venue's coordinates, exactly as live_pulse does.
  trip_pin as (
    select distinct on (ti.trip_id)
           ti.trip_id,
           v.id   as venue_id,
           v.name as venue_name,
           v.category,
           v.latitude, v.longitude,
           coalesce(v.cover_image_url, e.cover_image_url) as cover_url
      from public.trip_items ti
      left join public.events e on e.id = ti.event_id
      -- A venue stop points at its venue directly; an event stop borrows the venue the
      -- event is held at, the same way live_pulse does. A stop that resolves to neither
      -- simply cannot be mapped and drops out via the inner join.
      join public.venues v on v.id = coalesce(ti.venue_id, e.venue_id)
     where v.latitude is not null and v.longitude is not null
     order by ti.trip_id,
              -- the stop underway wins, then plan order
              case ti.state when 'current' then 0 else 1 end,
              ti.day_date nulls last, ti.sort_order, ti.created_at
  ),

  roster as (
    select trip_id, count(*)::int as n from public.trip_participants group by trip_id
  ),

  -- LAYER 1 + 2: outings, live and upcoming.
  outings as (
    select
      case when t.status = 'live' then 'live_outing' else 'upcoming_outing' end as kind,
      t.id, t.title, tp.category,
      tp.latitude, tp.longitude,
      tp.venue_name, tp.venue_id,
      case when t.start_date is not null then t.start_date::timestamptz else null end as starts_at,
      t.status,
      coalesce(r.n, 0) as participant_count,
      0 as live_count,
      pp.full_name, pp.avatar_url, tp.cover_url
    from visible_trips t
    join trip_pin tp on tp.trip_id = t.id
    left join roster r on r.trip_id = t.id
    left join public.public_profiles pp on pp.id = t.created_by
    cross join box
    where st_setsrid(st_makepoint(tp.longitude, tp.latitude), 4326)::geography && box.g
      and (p_category is null or tp.category = p_category)
      and (
        t.status = 'live'
        or (t.status = 'active'
            and t.start_date is not null
            and t.start_date >= current_date
            and t.start_date <= current_date + greatest(coalesce(p_upcoming_days, 14), 1))
      )
  ),

  -- LAYER 3: venues with present-tense activity, aggregated. Never one row per person.
  live_spots as (
    select 'live_spot'::text as kind,
           v.id, v.name as title, v.category,
           v.latitude, v.longitude,
           v.name as venue_name, v.id as venue_id,
           null::timestamptz as starts_at,
           'live'::text as status,
           0 as participant_count,
           count(*)::int as live_count,
           null::text as host_name, null::text as host_avatar,
           v.cover_image_url as cover_url
      from public.posts p
      join public.venues v on v.id = p.venue_id
      cross join box
     where p.status = 'published'
       and p.experience_type in ('live', 'on_the_way')
       and p.created_at >= now() - make_interval(mins => greatest(coalesce(p_window_mins, 180), 1))
       and not (p.user_id = any (public.hidden_user_ids()))
       and v.latitude is not null and v.longitude is not null
       and v.location && box.g
       and (p_market is null or v.market = p_market or v.market is null)
       and (p_category is null or v.category = p_category)
       -- DEDUPE: a venue that already carries a live-outing marker must not also get a
       -- busy-venue marker. They would land on identical coordinates and read as two
       -- separate things happening at one place.
       and not exists (
         select 1 from visible_trips t2
          join trip_pin tp2 on tp2.trip_id = t2.id
          where t2.status = 'live' and tp2.venue_id = v.id
       )
     group by v.id, v.name, v.category, v.latitude, v.longitude, v.cover_image_url
  ),

  merged as (
    select * from outings
    union all
    select * from live_spots
  )

  select kind, id, title, category, latitude, longitude, venue_name, venue_id,
         starts_at, status, participant_count, live_count, full_name, avatar_url, cover_url
    from (
      select m.*,
             -- Live first, then things about to happen. A map that buries the thing
             -- happening now under next Saturday's plan has the priority backwards.
             case m.kind when 'live_outing' then 0 when 'live_spot' then 1 else 2 end as ord,
             -- Within the upcoming tier, things in a category the caller actually explores
             -- come first. Ordering only: nothing is hidden for failing to match.
             case when m.category is not null
                       and m.category in (select category from my_categories)
                  then 0 else 1 end as interest_ord
        from merged m
    ) x
   order by ord, interest_ord, starts_at nulls last, live_count desc
   limit least(greatest(coalesce(p_limit, 60), 1), 200);
$$;

-- The old 8-argument signature would otherwise linger alongside the new one and callers
-- could bind to either.
drop function if exists public.map_experiences(
  double precision, double precision, double precision, double precision,
  text, integer, integer, integer);

grant execute on function public.map_experiences(
  double precision, double precision, double precision, double precision,
  text, integer, integer, integer, text) to authenticated;

-- ============================================================================
-- 2) SUPPORTING INDEXES
--    The bbox filter is served by the existing idx_venues_location (GiST). These cover
--    the joins the layers above make on top of it.
-- ============================================================================
-- (No index for trip_pin's ordering: idx_trip_items_trip on
-- trip_items (trip_id, day_date, sort_order) already exists from the coordination engine
-- and is an exact match. Creating a second one under a new name would duplicate it.)

create index if not exists trips_public_status_idx
  on public.collaborative_trips (status, start_date) where is_public;

-- Present-tense posts are the hot path for live_spot; the partial index keeps it small.
create index if not exists posts_live_venue_idx
  on public.posts (venue_id, created_at desc)
  where status = 'published' and experience_type in ('live', 'on_the_way');
