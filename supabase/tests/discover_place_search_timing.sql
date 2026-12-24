-- Timing of discover() relevance searches on the live catalogue: 20 runs per query, ms per search.
with q(t) as (values ('Chéraga'),('Hydra'),('Bab Ezzouar'),('KFC'),('restaurant'),('حيدرة'),('Thailand Garden')),
r as (select t, (select extract(epoch from (clock_timestamp() - s)) * 1000 / 20 from (select clock_timestamp() s) s0,
              lateral (select count(*) from generate_series(1,20) g, lateral public.discover('DZ', null, t, p_sort => 'relevance', p_limit => 20) d) x) ms,
        (select count(*) from public.discover('DZ', null, t, p_sort => 'relevance', p_limit => 50)) n
      from q)
select t as query, round(ms::numeric, 1) as ms_per_search, n as results_first_page from r;
