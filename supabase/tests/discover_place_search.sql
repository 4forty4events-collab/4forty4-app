-- Database tests for discover() place search (20261224130000). Read-only against live data: run with
--   npx supabase db query --linked -f supabase/tests/discover_place_search.sql
-- Any failed expectation raises an exception; the last statement prints the timings.
do $$
declare
  n int; m int; first_names text[]; top1 text; bad int; t0 timestamptz; ms numeric;
  q text;
begin
  -- 1. a single commune word matches addresses, not only names
  foreach q in array array['Chéraga','Hydra','Bab Ezzouar','Ben Aknoun','Dély Brahim','Kouba','El Biar'] loop
    select count(*) into n from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 50);
    select count(*) into m from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 50) d
      where public.place_key(d.item->>'name') not like '%' || public.place_query_key(q) || '%'
        and public.place_key(d.item->>'address') like '%' || public.place_query_key(q) || '%';
    if n < 20 or m < 1 then raise exception 'place "%": % results, % by address only (want >= 20 and >= 1)', q, n, m; end if;
  end loop;
  -- 2. accents, spellings and Arabic reach the same places
  foreach q in array array['Cheraga|Chéraga','Dely Ibrahim|Dély Brahim','Benaknoun|Ben Aknoun','Bab-Ezzouar|Bab Ezzouar','حيدرة|Hydra','الشراقة|Chéraga','باب الزوار|Bab Ezzouar','Algiers|Alger'] loop
    select count(*) into bad from (
      (select d.out_id from public.discover('DZ', null, split_part(q, '|', 2), p_sort => 'relevance', p_limit => 50) d
        where public.place_key(d.item->>'address') like '%' || public.place_query_key(split_part(q, '|', 2)) || '%')
      except
      (select d.out_id from public.discover('DZ', null, split_part(q, '|', 1), p_sort => 'relevance', p_limit => 50) d)) x;
    select count(*) into n from public.discover('DZ', null, split_part(q, '|', 1), p_sort => 'relevance', p_limit => 50);
    if n < 10 then raise exception 'variant "%" returns % results (want >= 10)', split_part(q, '|', 1), n; end if;
  end loop;
  -- 3. exact and partial business names still win
  select array_agg(d.item->>'name' order by d.sort_v desc) into first_names from (select * from public.discover('DZ', null, 'KFC', p_sort => 'relevance', p_limit => 4)) d;
  if first_names <> array['KFC','KFC','KFC','KFC'] then raise exception 'KFC: top 4 are %', first_names; end if;
  foreach q in array array['Thailand Garden','Garden City','Tartine','Broccoli','Sofitel Algiers Hamma Garden'] loop
    select d.item->>'name' into top1 from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 1) d;
    if top1 is distinct from q then raise exception 'name "%": first result is "%"', q, top1; end if;
  end loop;
  -- 4. a name containing the place outranks a venue that is merely located there
  foreach q in array array['Hydra','Chéraga','Ben Aknoun'] loop
    select count(*) into bad from (
      select d.sort_v, (public.place_key(d.item->>'name') like '%' || public.place_query_key(q) || '%') in_name
      from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 50) d) r
    where r.in_name and r.sort_v < (select max(d.sort_v) from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 50) d
                                    where public.place_key(d.item->>'name') not like '%' || public.place_query_key(q) || '%'
                                      and d.sort_v < 2e9 and d.sort_v >= 1.5e9);
    if bad > 0 then raise exception 'place "%": % name matches ranked below address-only matches', q, bad; end if;
  end loop;
  -- 5. performance on the live catalogue: 20 searches each
  foreach q in array array['Chéraga','Hydra','KFC','restaurant','حيدرة'] loop
    t0 := clock_timestamp();
    for i in 1..20 loop perform count(*) from public.discover('DZ', null, q, p_sort => 'relevance', p_limit => 20); end loop;
    ms := extract(epoch from clock_timestamp() - t0) * 1000 / 20;
    raise notice 'timing "%": % ms per search', q, round(ms, 1);
    if ms > 1500 then raise exception 'search "%" takes % ms', q, round(ms); end if;
  end loop;
  raise notice 'discover place search: all checks passed';
end $$;
