-- Rollback for 20261226100000_event_lifecycle.sql. Run only with approval.
-- Data loss: stated destinations, booking links and the "time unknown" flag. End times stay
-- (the column existed before). Undated and multi-day events disappear from lists again.
begin;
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
           to_jsonb(e.*) || jsonb_build_object('venues', jsonb_build_object('name', ev.name)) as item,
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
                else 1 end as band
    from public.events e
    left join public.venues ev on ev.id = e.venue_id
    where e.market = p_market
      and coalesce(e.end_time, e.start_time) >= now()
      and (p_starts_before is null or e.start_time <= p_starts_before)
      and (not p_featured or e.is_featured)
      and (p_kinds is null or 'event' = any(p_kinds))
      and (p_categories is null or e.category = any(p_categories))
      and (v_point is null or p_radius_m is null
           or (ev.location is not null and st_dwithin(ev.location, v_point, p_radius_m)))
      and (v_norm is null
           or translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') like '%' || v_like || '%' escape '\'
           or translate(public.f_unaccent(lower(e.title)), 'أإآٱةى', 'ااااهي') % v_norm)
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
      -- image-first bias: photo-less listings sink to the bottom of every result set
      + case when p_sort = 'relevance' then 0 when (v_asc <> c.has_cover) then 1e13 else 0 end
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
drop function if exists public.publish_event(uuid, text, text, text[], text, text, date, text, numeric, text, text, text, text, text, text, text, numeric, text, numeric, integer, date, text, uuid, text, text, text, text, text);
create or replace function public.publish_event(
  p_draft_id uuid,
  p_title text,
  p_category text,
  p_tags text[],
  p_description text,
  p_venue_name text,
  p_event_date date,
  p_event_time text,
  p_price numeric,
  p_price_note text,
  p_currency text,
  p_market text,
  p_cover_image_url text default null,
  p_contact_whatsapp text default null,
  p_contact_phone text default null,
  p_contact_instagram text default null,
  p_price_per_person numeric default null,
  p_price_type text default null,
  p_price_max numeric default null,
  p_duration_days integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm text;
  v_venue_id uuid;
  v_venue_city text;
  v_event_id uuid;
  v_tz text;
  v_time time;
  v_start_time timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;

  v_norm := lower(regexp_replace(btrim(p_venue_name), '\s+', ' ', 'g'));

  select id, city into v_venue_id, v_venue_city
  from public.venues
  where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = v_norm
    and market = p_market
  limit 1;

  if v_venue_id is null then
    insert into public.venues (name, market, category, tags, description, address, is_stub)
    values (p_venue_name, p_market, 'other', '{}', null, null, true)
    returning id, city into v_venue_id, v_venue_city;
  end if;

  v_tz := case p_market when 'DZ' then 'Africa/Algiers' else 'Africa/Harare' end;

  begin
    v_time := p_event_time::time;
  exception when others then
    v_time := null;
  end;

  if p_event_date is not null then
    v_start_time := (p_event_date + coalesce(v_time, time '00:00')) at time zone v_tz;
  end if;

  insert into public.events (
    venue_id, created_by, title, description, category, tags,
    start_time, price, price_note, currency, price_dzd, is_free,
    market, city, cover_image_url,
    contact_whatsapp, contact_phone, contact_instagram,
    price_per_person, price_type, price_max, duration_days
  )
  values (
    v_venue_id, auth.uid(), p_title, p_description, p_category, coalesce(p_tags, '{}'),
    v_start_time, p_price, p_price_note, p_currency,
    case when p_currency = 'DZD' then p_price end,
    (p_price is null and 'free' = any(coalesce(p_tags, '{}'))),
    p_market, v_venue_city, p_cover_image_url,
    p_contact_whatsapp, p_contact_phone, p_contact_instagram,
    p_price_per_person, p_price_type, p_price_max, coalesce(p_duration_days, 1)
  )
  returning id into v_event_id;

  update public.content_drafts
  set status = 'published',
      published_event_id = v_event_id,
      published_venue_id = v_venue_id,
      updated_at = now()
  where id = p_draft_id;

  return v_event_id;
end;
$$;
drop function if exists public.update_event(uuid, text, text, text[], text, text, date, text, numeric, text, text, text, text, text, text, text, numeric, text, numeric, integer, date, text, uuid, text, text, text, text, text);
create or replace function public.update_event(
  p_id uuid,
  p_title text,
  p_category text,
  p_tags text[],
  p_description text,
  p_venue_name text,
  p_event_date date,
  p_event_time text,
  p_price numeric,
  p_price_note text,
  p_currency text,
  p_market text,
  p_cover_image_url text,
  p_contact_whatsapp text,
  p_contact_phone text,
  p_contact_instagram text,
  p_price_per_person numeric default null,
  p_price_type text default null,
  p_price_max numeric default null,
  p_duration_days integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm text;
  v_venue_id uuid;
  v_venue_city text;
  v_tz text;
  v_time time;
  v_start_time timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin only.';
  end if;

  v_norm := lower(regexp_replace(btrim(p_venue_name), '\s+', ' ', 'g'));

  select id, city into v_venue_id, v_venue_city
  from public.venues
  where lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) = v_norm
    and market = p_market
  limit 1;

  if v_venue_id is null then
    insert into public.venues (name, market, category, tags, description, address, is_stub)
    values (p_venue_name, p_market, 'other', '{}', null, null, true)
    returning id, city into v_venue_id, v_venue_city;
  end if;

  v_tz := case p_market when 'DZ' then 'Africa/Algiers' else 'Africa/Harare' end;

  begin
    v_time := p_event_time::time;
  exception when others then
    v_time := null;
  end;

  if p_event_date is not null then
    v_start_time := (p_event_date + coalesce(v_time, time '00:00')) at time zone v_tz;
  end if;

  update public.events
  set venue_id = v_venue_id,
      title = p_title,
      description = p_description,
      category = p_category,
      tags = coalesce(p_tags, '{}'),
      start_time = v_start_time,
      price = p_price,
      price_note = p_price_note,
      currency = p_currency,
      price_dzd = case when p_currency = 'DZD' then p_price end,
      is_free = (p_price is null and 'free' = any(coalesce(p_tags, '{}'))),
      market = p_market,
      city = v_venue_city,
      cover_image_url = p_cover_image_url,
      contact_whatsapp = p_contact_whatsapp,
      contact_phone = p_contact_phone,
      contact_instagram = p_contact_instagram,
      price_per_person = p_price_per_person,
      price_type = p_price_type,
      price_max = p_price_max,
      duration_days = coalesce(p_duration_days, 1)
  where id = p_id;

  return p_id;
end;
$$;
grant execute on function public.publish_event(uuid, text, text, text[], text, text, date, text, numeric, text, text, text, text, text, text, text, numeric, text, numeric, integer), public.update_event(uuid, text, text, text[], text, text, date, text, numeric, text, text, text, text, text, text, text, numeric, text, numeric, integer) to authenticated;
alter table public.events drop constraint if exists events_end_after_start;
alter table public.events drop column if exists visible_until, drop column if exists booking_url, drop column if exists destination, drop column if exists start_time_known;
drop function if exists public.event_visible_until(timestamptz, timestamptz, integer, boolean, text);
drop function if exists public.event_end_from(date, time, date, text, text);
commit;
