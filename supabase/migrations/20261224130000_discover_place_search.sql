-- discover(): a single place word ("Chéraga", "Hydra", "Bab Ezzouar", "حيدرة") now matches venue
-- ADDRESSES, not only names. Before, addresses were searched only for multi-word text, so a lone
-- commune name found just the venues named after it.
--   * place_key(): accents, Arabic alef/hamza/ta-marbuta/alef-maqsura forms, spaces, hyphens and
--     apostrophes folded, and the Ibrahim/Brahim spelling unified, so "Dely Ibrahim", "Dély Brahim",
--     "Ben Aknoun", "Benaknoun" and "Bab-Ezzouar" compare equal.
--   * place_aliases: Arabic and English names of Algiers communes mapped to the Latin spelling
--     addresses use ("الشراقة" -> cheraga, "Algiers" -> alger). Data, not venue records.
--   * Ranking: a new band 1.5 = the query names the venue's place, not the venue. It sits below every
--     name match (band 2-3: exact, starts-with, contains, all words) and above fuzzy matches (band 1),
--     so an exact business name always outranks an incidental address match.
-- Everything else in discover() is unchanged. Rollback: supabase/rollbacks/20261224130000_discover_place_search.sql
begin;

create table if not exists public.place_aliases (
  alias text primary key,      -- folded with place_key()
  canonical text not null      -- folded with place_key(): the spelling found in addresses
);
alter table public.place_aliases enable row level security;
drop policy if exists place_aliases_read on public.place_aliases;
create policy place_aliases_read on public.place_aliases for select using (true);

create or replace function public.place_key(t text)
returns text language sql immutable parallel safe as $$
  select replace(regexp_replace(translate(public.f_unaccent(lower(coalesce(t, ''))), 'أإآٱةى', 'ااااهي'), '[[:space:]''’`.,-]+', '', 'g'), 'ibrahim', 'brahim')
$$;

create or replace function public.place_query_key(t text)
returns text language sql stable parallel safe set search_path to 'public' as $$
  select coalesce((select a.canonical from public.place_aliases a where a.alias = public.place_key(t)), public.place_key(t))
$$;

insert into public.place_aliases (alias, canonical)
select distinct on (public.place_key(a)) public.place_key(a), public.place_key(c) from (values
  ('Algiers','Alger'),('الجزائر','Alger'),('الجزائر العاصمة','Alger'),('الجزائر الوسطى','Alger Centre'),('Algiers Centre','Alger Centre'),
  ('الشراقة','Cheraga'),('Chéraga','Cheraga'),('حيدرة','Hydra'),('القبة','Kouba'),('باب الزوار','Bab Ezzouar'),('بن عكنون','Ben Aknoun'),
  ('الأبيار','El Biar'),('الابيار','El Biar'),('دالي ابراهيم','Dely Brahim'),('دالي إبراهيم','Dely Brahim'),('درارية','Draria'),
  ('برج الكيفان','Bordj El Kiffan'),('المحمدية','Mohammadia'),('القصبة','Casbah'),('باب الوادي','Bab El Oued'),
  ('سطاوالي','Staoueli'),('زرالدة','Zeralda'),('عين البنيان','Ain Benian'),('بئر مراد رايس','Bir Mourad Rais'),('بئر خادم','Birkhadem'),
  ('بوزريعة','Bouzareah'),('الحراش','El Harrach'),('حسين داي','Hussein Dey'),('بلوزداد','Belouizdad'),('عين طاية','Ain Taya'),
  ('الرويبة','Rouiba'),('الرغاية','Reghaia'),('برج البحري','Bordj El Bahri'),('المرسى','El Marsa'),('الدار البيضاء','Dar El Beida'),
  ('سيدي امحمد','Sidi M''Hamed'),('المدنية','El Madania'),('المرادية','El Mouradia'),('بولوغين','Bologhine'),('الشراڨة','Cheraga'),
  ('أولاد فايت','Ouled Fayet'),('العاشور','El Achour'),('السويدانية','Souidania'),('الدويرة','Douera'),('براقي','Baraki'),('بئر توتة','Birtouta'),
  ('Bordj El Kifan','Bordj El Kiffan'),('Dar El Beïda','Dar El Beida'),('Staouéli','Staoueli'),('Zéralda','Zeralda')
) x(a, c)
on conflict (alias) do update set canonical = excluded.canonical;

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
        when 'rating'    then round(coalesce(c.rating, -1) * 1000)
        when 'trending'  then round(coalesce(c.rating, 0) * ln(coalesce(c.review_count, 0) + 1) * 1000)
        when 'relevance' then c.band * 1000000000::numeric
                              + floor(coalesce(c.sim, 0)::numeric * 20) * 10000000
                              + case when c.has_cover then 5000000 else 0 end
                              + round(coalesce(c.sim, 0)::numeric * 1000000)
        when 'gems'      then round(coalesce(c.rating, -1) * 1000)
                             - case when coalesce(c.review_count, 0) between 3 and 300 then 0 else 200000 end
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

commit;
