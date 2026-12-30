-- Everything about the public and private schemas that a migration could change, one line each. Read only.
select 'fn '||p.oid::regprocedure||' '||md5(pg_get_functiondef(p.oid))||' '||coalesce((select string_agg(a::text,',' order by a::text) from unnest(p.proacl) a),'') from pg_proc p where p.pronamespace in (select oid from pg_namespace where nspname in('public','private')) and p.prokind='f' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
union all select 'trg '||tgrelid::regclass||' '||pg_get_triggerdef(t.oid)||tgenabled::text from pg_trigger t join pg_class c on c.oid=tgrelid where not tgisinternal and relnamespace='public'::regnamespace
union all select 'pol '||tablename||' '||policyname||' '||cmd||roles::text||md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname in('public','realtime')
union all select 'tbl '||c.oid::regclass||' '||relrowsecurity||' '||coalesce((select string_agg(a::text,',' order by a::text) from unnest(relacl) a),'') from pg_class c where relnamespace='public'::regnamespace and relkind in('r','v','p')
union all select 'col '||table_name||'.'||column_name||' '||data_type||coalesce(column_default,'') from information_schema.columns where table_schema='public'
union all select 'con '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
union all select 'idx '||indexdef from pg_indexes where schemaname='public'
union all select 'pub '||tablename from pg_publication_tables where schemaname='public'
order by 1;
