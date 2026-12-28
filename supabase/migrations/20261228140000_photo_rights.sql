-- Photos of unknown rights are not shown. Places were first collected with photographs from Google
-- Maps; nobody has given Purday the right to show them. The place, its Google reference and the
-- address of every such photo are kept, in a table only the owner's side can read.
--   Undo: supabase/rollbacks/20261228140000_photo_rights.rollback.sql
begin;

-- One row per photo: where it came from, where it stood, and whether anyone has the right to show it.
create table if not exists public.venue_photo_rights (
  venue_id    uuid        not null references public.venues(id) on delete cascade,
  url         text        not null,
  origin      text        not null default 'google_maps',
  was_cover   boolean     not null default false,
  gallery_pos integer,                                   -- its place in the gallery, from 1
  rights      text        not null default 'unresolved' check (rights in ('unresolved', 'granted', 'refused')),
  rights_note text,                                      -- who gave the right, when, and the proof
  withheld_at timestamptz not null default now(),
  primary key (venue_id, url),
  constraint granted_needs_proof check (rights <> 'granted' or length(btrim(coalesce(rights_note, ''))) >= 10)
);
alter table public.venue_photo_rights enable row level security;
revoke all on public.venue_photo_rights from public, anon, authenticated;
comment on table public.venue_photo_rights is 'Private. Photos kept off display until their rights are settled.';

create or replace function public.photo_needs_rights(p_url text) returns boolean
language sql immutable as $$ select coalesce(p_url, '') ~ '/listings/google/|googleusercontent\.com|ggpht\.com|places\.googleapis\.com' $$;

-- Whatever writes a place (import, admin form, curation), a Google photo without a granted right is
-- written down in the register and left out of the public row.
create or replace function public.withhold_unlicensed_photos() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_blocked text[];
begin
  if current_setting('purday.photo_undo', true) = 'on' then return new; end if; -- only the undo file sets this
  select array_agg(distinct u) into v_blocked
    from unnest(coalesce(new.image_urls, '{}') || new.cover_image_url) u
   where public.photo_needs_rights(u)
     and not exists (select 1 from public.venue_photo_rights r where r.venue_id = new.id and r.url = u and r.rights = 'granted');
  if v_blocked is null then return new; end if;
  -- the register points at the place, so a photo sent along with a brand-new place is only left out
  if tg_op = 'UPDATE' then
    insert into public.venue_photo_rights (venue_id, url, was_cover, gallery_pos)
      select new.id, u, coalesce(u = new.cover_image_url, false), array_position(new.image_urls, u) from unnest(v_blocked) u
      on conflict (venue_id, url) do nothing;
  end if;
  if new.cover_image_url = any (v_blocked) then new.cover_image_url := null; end if;
  if new.image_urls && v_blocked then
    new.image_urls := coalesce((select array_agg(u order by n) from unnest(new.image_urls) with ordinality x(u, n) where u <> all (v_blocked)), '{}');
  end if;
  return new;
end $$;
revoke all on function public.withhold_unlicensed_photos() from public, anon, authenticated;
drop trigger if exists venues_photo_rights on public.venues;
create trigger venues_photo_rights before insert or update of cover_image_url, image_urls on public.venues
  for each row execute function public.withhold_unlicensed_photos();

-- With few photos left, "photos first" would list a place across town before the one next door, and an
-- unrated place before a well-rated one. Each order now means what it says. A photo still counts a
-- little inside a place's own quality and in search, as before.
CREATE OR REPLACE FUNCTION public.discover(p_market text, p_categories text[] DEFAULT NULL::text[], p_text text DEFAULT NULL::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_radius_m double precision DEFAULT NULL::double precision, p_kinds text[] DEFAULT NULL::text[], p_sort text DEFAULT 'recent'::text, p_cursor jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 20, p_starts_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_featured boolean DEFAULT false)
 RETURNS TABLE(kind text, item jsonb, distance_m double precision, sort_v double precision, out_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_point  geography := case when p_lat is not null and p_lng is not null
                          then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography end;
  v_asc    boolean := (p_sort = 'distance');
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_norm   text := case when p_text is not null and length(btrim(p_text)) > 0
                     then translate(public.f_unaccent(lower(btrim(regexp_replace(p_text, '\s+', ' ', 'g')))), 'أإآٱةى', 'ااااهي') end;
  v_words  text[] := case when p_text is not null and length(btrim(p_text)) > 0
                     then array(select w from unnest(string_to_array(translate(public.f_unaccent(lower(btrim(regexp_replace(p_text, '\s+', ' ', 'g')))), 'أإآٱةى', 'ااااهي'), ' ')) w where length(w) >= 2) end;
  -- LIKE-safe copy of the query: escape \ % _ so a literal '%' in a search term
  -- can't act as a wildcard. Paired with `escape '\'` on every LIKE below.
  v_like   text := case when v_norm is not null
                     then replace(replace(replace(v_norm, '\', '\\'), '%', '\%'), '_', '\_') end;
  -- the query as a place: accents, Arabic letter forms, spaces, hyphens and apostrophes folded, and
  -- known alternative names (Arabic, English, "Dely Ibrahim") mapped to the spelling addresses use
  v_place  text := case when v_norm is not null then public.place_query_key(v_norm) end;
  v_cur_v  double precision := case when p_cursor ? 'v'  then (p_cursor->>'v')::double precision end;
  v_cur_id uuid             := case when p_cursor ? 'id' then (p_cursor->>'id')::uuid end;
begin
  return query
  with cand as (
    select 'venue'::text as kind, v.id, to_jsonb(v.*) as item,
           case when v_point is not null and v.location is not null
             then st_distance(v.location, v_point) end as dist,
           v.created_at, v.rating::double precision as rating, v.review_count,
           (nullif(btrim(v.cover_image_url), '') is not null) as has_cover,
           -- Bayesian rating: a 4.6 from 300 people outranks a 5.0 from 2 (prior 4.0 over 25 votes).
           ((coalesce(v.rating, 3.7)::numeric * coalesce(v.review_count, 0) + 4.0 * 25)
             / (coalesce(v.review_count, 0) + 25))::double precision as brating,
           -- 0..1 listing quality, the same recipe as lib/architect/select.js qualityScore().
           (0.45 * least(1, greatest(0, ((coalesce(v.rating, 3.7)::numeric * coalesce(v.review_count, 0) + 4.0 * 25)
                     / (coalesce(v.review_count, 0) + 25) - 3.3) / 1.5))
            + 0.25 * case when coalesce(array_length(v.image_urls, 1), 0) >= 3 then 1
                          when coalesce(array_length(v.image_urls, 1), 0) = 2 then 0.8
                          when nullif(btrim(v.cover_image_url), '') is not null or coalesce(array_length(v.image_urls, 1), 0) = 1 then 0.55
                          else 0 end
            + 0.2 * ((case when v.hours is not null and v.hours::text not in ('{}', 'null') then 0.4 else 0 end)
                   + (case when length(coalesce(v.description, '')) > 40 then 0.3 else 0 end)
                   + (case when v.menu_status in ('scraped', 'manual') then 0.3 else 0 end))
            + 0.1 * least(1, log(1 + coalesce(v.review_count, 0)) / 3))::double precision as quality,
           case when v_norm is not null then greatest(
             case when translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') = v_norm then 1.0
                  when translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') like v_like || '%' escape '\' then 0.97
                  when translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 0.9
                  else 0 end,
             word_similarity(v_norm, translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي')),
             similarity(translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي'), v_norm),
             case when translate(public.f_unaccent(lower(coalesce(v.description, ''))), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 0.55 else 0 end,
             similarity(translate(public.f_unaccent(lower(coalesce(v.description, ''))), 'أإآٱةى', 'ااااهي'), v_norm)) end as sim,
           case when v_norm is null then 0
                when translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') = v_norm then 3
                when translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 2
                when v.category = v_norm then 2
                when coalesce(array_length(v_words, 1), 0) > 0 and not exists (
                  select 1 from unnest(v_words) w
                  where position(replace(w, 'ibrahim', 'brahim') in replace(translate(public.f_unaccent(lower(v.name || ' ' || coalesce(v.address, '') || ' ' || v.category)), 'أإآٱةى', 'ااااهي'), 'ibrahim', 'brahim')) = 0) then 2
                when (v_place is not null and length(v_place) >= 4 and public.place_key(coalesce(v.address, '')) like '%' || v_place || '%') then 1.5
                else 1 end as band
    from public.venues v
    where v.market = p_market
      and v.is_stub = false
      -- agencies sell trips; they are found by searching or asking for them, never as a place to go
      and (v.category is distinct from 'travel' or v_norm is not null or 'travel' = any(coalesce(p_categories, '{}')))
      and (not p_featured or v.is_featured)
      and (p_kinds is null or 'venue' = any(p_kinds))
      and (p_categories is null or v.category = any(p_categories))
      and (v_point is null or p_radius_m is null
           or (v.location is not null and st_dwithin(v.location, v_point, p_radius_m)))
      and (v_norm is null
           or translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\'
           or translate(public.f_unaccent(lower(coalesce(v.description, ''))), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\'
           or translate(public.f_unaccent(lower(v.name)), 'أإآٱةى', 'ااااهي') % v_norm
           or translate(public.f_unaccent(lower(coalesce(v.description, ''))), 'أإآٱةى', 'ااااهي') % v_norm
           or v.category = v_norm
           or (v_place is not null and length(v_place) >= 4 and public.place_key(coalesce(v.address, '')) like '%' || v_place || '%')
           or (coalesce(array_length(v_words, 1), 0) > 1 and not exists (
                select 1 from unnest(v_words) w
                where position(replace(w, 'ibrahim', 'brahim') in replace(translate(public.f_unaccent(lower(v.name || ' ' || coalesce(v.address, '') || ' ' || v.category)), 'أإآٱةى', 'ااااهي'), 'ibrahim', 'brahim')) = 0)))
    union all
    select 'event'::text as kind, e.id,
           to_jsonb(e.*) || jsonb_build_object('venues', jsonb_build_object('name', ev.name), 'organizer_name', eo.name) as item,
           case when v_point is not null and ev.location is not null
             then st_distance(ev.location, v_point) end as dist,
           e.created_at, null::double precision as rating, null::integer as review_count,
           (nullif(btrim(e.cover_image_url), '') is not null) as has_cover,
           null::double precision as brating,
           (case when nullif(btrim(e.cover_image_url), '') is not null then 0.6 else 0.45 end)::double precision as quality,
           case when v_norm is not null then greatest(
             case when translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') = v_norm then 1.0
                  when translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') like v_like || '%' escape '\' then 0.97
                  when translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 0.9
                  else 0 end,
             word_similarity(v_norm, translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي')),
             similarity(translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي'), v_norm)) end as sim,
           case when v_norm is null then 0
                when translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') = v_norm then 3
                when translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 2
                when translate(public.f_unaccent(lower(concat_ws(' ', ev.name, e.destination, eo.name))), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\' then 2
                else 1 end as band
    from public.events e
    left join public.venues ev on ev.id = e.venue_id
    left join public.organizers eo on eo.id = e.organizer_id
    where e.market = p_market
      -- over only when its last day is over (see event_visible_until); no date, no listing
      and e.visible_until > now()
      -- a cancelled event is findable by name (people looking must learn it), never promoted
      and (e.status <> 'cancelled' or v_norm is not null)
      and (p_starts_before is null or e.start_time <= p_starts_before)
      and (not p_featured or e.is_featured)
      and (p_kinds is null or 'event' = any(p_kinds))
      and (p_categories is null or e.category = any(p_categories))
      and (v_point is null or p_radius_m is null
           or (ev.location is not null and st_dwithin(ev.location, v_point, p_radius_m)))
      and (v_norm is null
           or translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\'
           or translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') % v_norm
           -- by place, destination, organiser or what it says: every word of the query must appear
           or e.category = v_norm
           or (coalesce(array_length(v_words, 1), 0) > 0 and not exists (
                select 1 from unnest(v_words) w where position(w in translate(public.f_unaccent(lower(concat_ws(' ', e.title, ev.name, e.destination, e.city, e.source_name, eo.name, e.description, array_to_string(e.tags, ' ')))), 'أإآٱةى', 'ااااهي')) = 0)))
  ),
  scored as (
    select c.*, (
      (case p_sort
        when 'distance'  then round(coalesce(c.dist, 1e12))
        when 'rating'    then round(coalesce(c.brating, -1) * 100000) + round(coalesce(c.quality, 0) * 10000)
        when 'trending'  then round(coalesce(c.brating, 0) * ln(coalesce(c.review_count, 0) + 1) * 1000)
        when 'relevance' then c.band * 1000000000::numeric
                              + floor(coalesce(c.sim, 0)::numeric * 20) * 10000000
                              + case when c.has_cover then 5000000 else 0 end
                              + round(coalesce(c.quality, 0)::numeric * 4000000)
                              + round(coalesce(c.sim, 0)::numeric * 1000000)
        when 'gems'      then round(coalesce(c.brating, -1) * 1000) + round(coalesce(c.quality, 0) * 100)
                             - case when coalesce(c.review_count, 0) between 20 and 400 then 0 else 200000 end
        else floor(extract(epoch from c.created_at) * 1000)
      end)
    )::double precision as sort_v
    from cand c
  )
  select s.kind, s.item, s.dist, s.sort_v, s.id
  from scored s
  where p_cursor is null
     or (v_asc     and (s.sort_v > v_cur_v or (s.sort_v = v_cur_v and s.id > v_cur_id)))
     or (not v_asc and (s.sort_v < v_cur_v or (s.sort_v = v_cur_v and s.id < v_cur_id)))
  order by
    case when v_asc then s.sort_v end asc  nulls last,
    case when not v_asc then s.sort_v end desc nulls last,
    case when v_asc then s.id end asc,
    case when not v_asc then s.id end desc
  limit v_limit;
end $function$;

commit;
