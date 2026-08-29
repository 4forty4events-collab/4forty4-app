-- Stage 6F — Grant hardening and two defects found by post-install verification.
--
-- The four Stage 6 migrations are applied. Verifying the LIVE database (rather than
-- re-reading the files) turned up three things that static review had not:
--
-- 1) THE PUBLIC DEFAULT.  PostgreSQL grants EXECUTE on a new function to PUBLIC unless
--    you say otherwise, and PUBLIC includes `anon`. During consolidation I "tightened"
--    is_profile_public() and can_view_profile() by narrowing their explicit grant from
--    `anon, authenticated` to `authenticated` — which changed nothing, because the
--    implicit PUBLIC grant was still there. Probing the live API as an unauthenticated
--    client confirmed both were still reachable.
--
--    The project already had the right convention and I did not follow it:
--    20260703170000 revokes queue_notification FROM PUBLIC, ANON, AUTHENTICATED before
--    granting. Every internal helper below now does the same. A bare `grant ... to X`
--    narrows nothing on its own.
--
--    No data was exposed by this: both accounts in the database are profile_visibility
--    'private', so search_people returned empty to anon. It was a latent exposure that
--    would have opened the moment anyone made their profile discoverable.
--
-- 2) map_experiences() RETURNED 500 ON A DEGENERATE VIEWPORT. A bounding box spanning the
--    world makes st_makeenvelope raise "Antipodal (180 degrees long) edge detected". The
--    box is now clamped, so an oversized request yields a large valid box, not an error.
--
-- 3) message_permission() ADVISED ANONYMOUS CALLERS. With auth.uid() null it fell through
--    to 'request'. Harmless — the write path refuses anyway — but wrong, and it is the
--    sort of wrong answer a client renders a button from.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push`. Idempotent: safe to re-run.
--
-- ORDER: after 20260902120000_message_requests.

-- ============================================================================
-- 1) GRANT HARDENING — revoke first, then grant exactly.
-- ============================================================================

-- 1a. INTERNAL ONLY — called exclusively from SECURITY DEFINER bodies, which execute as
--     the owner and need no grant at all. Each takes arbitrary user ids, so a client
--     grant is a relationship-enumeration surface, one pair at a time.
revoke execute on function public.is_profile_public(uuid) from public, anon, authenticated;
revoke execute on function public.can_view_profile(uuid)  from public, anon, authenticated;

-- 1b. AUTHENTICATED ONLY — the app calls these; an unauthenticated caller must not be
--     able to enumerate people or read a request inbox.
revoke execute on function public.search_people(text, integer) from public, anon;
revoke execute on function public.suggested_explorers(text, integer) from public, anon;
revoke execute on function public.taggable_people(uuid) from public, anon;
revoke execute on function public.tag_person_in_post(uuid, uuid, integer) from public, anon;
revoke execute on function public.respond_to_tag(uuid, boolean) from public, anon;
revoke execute on function public.untag_self(uuid) from public, anon;
revoke execute on function public.cancel_tag(uuid, uuid) from public, anon;
revoke execute on function public.my_pending_tags() from public, anon;
revoke execute on function public.send_message_request(uuid, text) from public, anon;
revoke execute on function public.respond_to_message_request(uuid, boolean) from public, anon;
revoke execute on function public.my_message_requests() from public, anon;
revoke execute on function public.message_request_count() from public, anon;

grant execute on function public.search_people(text, integer) to authenticated;
grant execute on function public.suggested_explorers(text, integer) to authenticated;
grant execute on function public.taggable_people(uuid) to authenticated;
grant execute on function public.tag_person_in_post(uuid, uuid, integer) to authenticated;
grant execute on function public.respond_to_tag(uuid, boolean) to authenticated;
grant execute on function public.untag_self(uuid) to authenticated;
grant execute on function public.cancel_tag(uuid, uuid) to authenticated;
grant execute on function public.my_pending_tags() to authenticated;
grant execute on function public.send_message_request(uuid, text) to authenticated;
grant execute on function public.respond_to_message_request(uuid, boolean) to authenticated;
grant execute on function public.my_message_requests() to authenticated;
grant execute on function public.message_request_count() to authenticated;

-- 1c. DELIBERATELY ANON-READABLE — these back content guests can already see. Restated
--     explicitly so the intent is on the record rather than inherited from a default.
--       explorer_passport_visible  gated by can_view_profile; a private profile returns
--                                  {"private": true} to everyone who is not its owner
--       post_tagged_people         accepted tags on posts that are themselves public
--       posts_tagged_people        the batch form of the same
grant execute on function public.explorer_passport_visible(uuid) to anon, authenticated;
grant execute on function public.post_tagged_people(uuid) to anon, authenticated;
grant execute on function public.posts_tagged_people(uuid[]) to anon, authenticated;

-- 1d. UNCHANGED, deliberately. RLS policies evaluate as the CALLING role, so revoking
--     either of these would make ordinary reads fail across the app:
--       blocked_user_ids()  — referenced by 22 SELECT policies
--       is_restricted_by()  — referenced by the post_comments policy

-- 1e. A LIVE UNAUTHENTICATED WRITE PATH, found by the same audit.
--
--     advance_outing(p_trip) shipped in 20260802120000 with:
--       · SECURITY DEFINER
--       · no GRANT and no REVOKE  -> the PUBLIC default applies -> anon can call it
--       · no authorization check in its body
--
--     Verified against production: an anonymous POST to /rpc/advance_outing returned 204.
--     Anyone holding a trip uuid — every participant, and anyone who has seen a public
--     trip's id — could promote someone else's outing to its next stop.
--
--     It was never meant to be reachable: it is an internal helper called only by
--     complete_stop() and skip_stop(), which check can_edit_trip() first and are
--     SECURITY DEFINER, so they execute as the owner and are unaffected by the revoke.
--
--     Fixed twice over. The revoke is the fix; the in-body check is there so that if some
--     future migration grants this again, it still cannot be used to drive an outing the
--     caller has no rights to.
create or replace function public.advance_outing(p_trip uuid)
returns void language plpgsql security definer set search_path = public as $adv$
declare v_next uuid;
begin
  -- Defence in depth. complete_stop/skip_stop have already checked this; a direct caller
  -- has not. auth.uid() is null for anon, so can_edit_trip is false and this refuses.
  if not public.can_edit_trip(p_trip, auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if exists (select 1 from public.trip_items where trip_id = p_trip and state = 'current') then
    return;   -- something is already underway
  end if;
  select id into v_next from public.trip_items
    where trip_id = p_trip and state = 'upcoming'
    order by day_date nulls first, sort_order, created_at
    limit 1;
  if v_next is not null then
    update public.trip_items set state = 'current' where id = v_next;
  end if;
end $adv$;
revoke execute on function public.advance_outing(uuid) from public, anon, authenticated;

-- ============================================================================
-- 2) message_permission: an anonymous caller is refused, not advised
-- ============================================================================
create or replace function public.message_permission(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $fn$
declare v_pref text; v_status text; v_responded timestamptz; v_ctx text;
begin
  -- Signed out: there is no ladder to be on.
  if auth.uid() is null then
    return jsonb_build_object('state', 'refused', 'reason', 'signed_out');
  end if;
  if p_user is null or p_user = auth.uid() then
    return jsonb_build_object('state', 'refused', 'reason', 'self');
  end if;
  if public.is_blocked(auth.uid(), p_user) then
    return jsonb_build_object('state', 'refused', 'reason', 'unavailable');
  end if;

  if exists (
    select 1 from public.direct_messages m
     where (m.sender_id = auth.uid() and m.recipient_id = p_user)
        or (m.sender_id = p_user and m.recipient_id = auth.uid())
  ) then
    return jsonb_build_object('state', 'allowed', 'reason', 'thread');
  end if;
  if exists (
    select 1 from public.message_requests r
     where r.status = 'accepted'
       and ((r.sender_id = auth.uid() and r.recipient_id = p_user)
         or (r.sender_id = p_user and r.recipient_id = auth.uid()))
  ) then
    return jsonb_build_object('state', 'allowed', 'reason', 'accepted_request');
  end if;
  if public.explorer_credits(auth.uid()) >= 1 then
    return jsonb_build_object('state', 'allowed', 'reason', 'earned');
  end if;

  select coalesce(s.allow_requests_from, 'everyone') into v_pref
    from public.user_settings s where s.user_id = p_user;
  v_pref := coalesce(v_pref, 'everyone');

  v_ctx := public.shared_context_label(auth.uid(), p_user);

  if v_pref = 'nobody' then
    return jsonb_build_object('state', 'refused', 'reason', 'not_accepting');
  end if;
  if v_pref = 'shared' and v_ctx is null then
    return jsonb_build_object('state', 'refused', 'reason', 'no_shared_context');
  end if;

  select r.status, r.responded_at into v_status, v_responded
    from public.message_requests r
   where r.sender_id = auth.uid() and r.recipient_id = p_user;

  if v_status = 'pending' then
    return jsonb_build_object('state', 'refused', 'reason', 'already_requested');
  end if;
  if v_status = 'declined' and v_responded > now() - interval '30 days' then
    return jsonb_build_object('state', 'refused', 'reason', 'unavailable');
  end if;

  return jsonb_build_object('state', 'request', 'reason', 'may_request', 'context', v_ctx);
end $fn$;
revoke execute on function public.message_permission(uuid) from public, anon;
grant execute on function public.message_permission(uuid) to authenticated;

-- ============================================================================
-- 3) map_experiences: a degenerate viewport must not raise.
--    Restated in full; only the `box` CTE changed.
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
  -- The viewport, CLAMPED before it becomes an envelope.
  --
  -- st_makeenvelope raises "Antipodal (180 degrees long) edge detected" on a box whose
  -- longitude span approaches 360 degrees, which surfaced as a 500 from the RPC rather
  -- than an empty result. A real map viewport is never more than a few degrees wide, so
  -- the span is capped and the latitude held inside the Mercator-usable range. A caller
  -- asking for the whole world now gets a large-but-valid box instead of an error.
  with box as (
    select st_makeenvelope(c_lng - h_lng, c_lat - h_lat, c_lng + h_lng, c_lat + h_lat, 4326)::geography as g
      from (
        select
          greatest(-179.0, least(179.0, (least(p_min_lng, p_max_lng) + greatest(p_min_lng, p_max_lng)) / 2)) as c_lng,
          greatest(-84.0,  least(84.0,  (least(p_min_lat, p_max_lat) + greatest(p_min_lat, p_max_lat)) / 2)) as c_lat,
          least(20.0, greatest(0.0001, abs(greatest(p_min_lng, p_max_lng) - least(p_min_lng, p_max_lng)) / 2)) as h_lng,
          least(20.0, greatest(0.0001, abs(greatest(p_min_lat, p_max_lat) - least(p_min_lat, p_max_lat)) / 2)) as h_lat
      ) b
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
revoke execute on function public.map_experiences(
  double precision, double precision, double precision, double precision,
  text, integer, integer, integer, text) from public, anon;
grant execute on function public.map_experiences(
  double precision, double precision, double precision, double precision,
  text, integer, integer, integer, text) to authenticated;
