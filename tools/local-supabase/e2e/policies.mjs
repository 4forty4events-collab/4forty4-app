// Realtime runs row policies as each subscriber's role; a policy function that role may not
// execute stops live delivery for every subscriber. None may exist on a published table.
import { ok, finish, psql } from './lib.mjs';
const bad = psql(`select distinct r.rolname||' cannot run '||p.proname||' (policy on '||c.relname||')'
 from pg_policy pol join pg_class c on c.oid = pol.polrelid
 join pg_publication_tables t on t.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = c.relname and c.relnamespace = 'public'::regnamespace
 join pg_depend d on d.classid = 'pg_policy'::regclass and d.objid = pol.oid and d.refclassid = 'pg_proc'::regclass
 join pg_proc p on p.oid = d.refobjid cross join pg_roles r
 where r.rolname in ('anon', 'authenticated') and pol.polcmd in ('r', '*') and (pol.polroles = '{0}' or r.oid = any(pol.polroles)) and not has_function_privilege(r.oid, p.oid, 'execute')`);
ok('realtime', 'every policy function on a live table can run for every subscriber', bad === '', bad);
finish('policies');
