select schemaname||'.'||tablename as t, (xpath('/row/j/text()', query_to_xml(format('select coalesce(jsonb_agg(to_jsonb(x)),''[]''::jsonb)::text as j from %I.%I x', schemaname, tablename), false, true, '')))[1]::text as j
from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys' order by 1;
