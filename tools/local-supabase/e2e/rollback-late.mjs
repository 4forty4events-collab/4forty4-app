// The catalogue change, and the organiser + event migrations, applied and undone on local
// synthetic rows that carry the ids and categories named in the reviewed SQL.
import fs from 'node:fs'; import { ok, finish, psql, psqlFile } from './lib.mjs';
const R = new URL('../../../', import.meta.url); const f = (p) => new URL(p, R);
// newest first: RC3 comes off before what it stands on, and goes back at the end
for (const m of ['20261228120000_time_and_menus', '20261228100000_event_evidence', '20261227100000_event_watch']) psqlFile(f(`supabase/rollbacks/${m}.rollback.sql`));
const apply = fs.readFileSync(f('tools/discovery/release/catalogue-quality.sql'), 'utf8');
const rows = [...apply.matchAll(/^\s*\('([0-9a-f-]{36})'(?:::uuid)?,\s*'([a-z_]+)'/gm)].map((m) => [m[1], m[2]]); const ids = rows.map((r) => `'${r[0]}'`).join(',');
psql(`delete from venues where id in (${ids}); insert into venues (id, name, market, category, source) values ${rows.map(([i, c], n) => `('${i}', 'Ligne ${n}', 'DZ', '${c}', 'discovery')`).join(',')} on conflict do nothing`);
psql(`update venues set last_curated_at = now() where id = '${rows[0][0]}'`); // someone curated it since
const snap = () => psql(`select md5(string_agg(id::text||category||is_stub||coalesce(needs_review::text,''), '' order by id)) from venues where id in (${ids})`); const before = snap();
psql(apply); const n = () => psql(`select count(*) filter (where is_stub)||'|'||count(*) filter (where needs_review) from venues where id in (${ids})`); const a = n();
ok('catalogue', 'applies: hides and queues, and skips a listing someone curated since', a.split('|')[0] === '185' && psql(`select is_stub from venues where id = '${rows[0][0]}'`) === 'f', { rows: rows.length, hiddenQueued: a }); psql(apply); ok('catalogue', 'applying twice changes nothing more', n() === a);
psqlFile(f('tools/discovery/release/catalogue-quality.rollback.sql')); ok('catalogue', 'the undo restores every row exactly', snap() === before); psql(`delete from venues where id in (${ids})`);
const has = (t) => psql(`select to_regclass('public.${t}') is not null`) === 't'; const ev = psql('select count(*) from events'); const M = '20261226130000_organisers_and_harvest';
psqlFile(f(`supabase/rollbacks/${M}.rollback.sql`)); ok('organisers', 'undo removes the directory and keeps events and the older harvester', !has('organiser_directory') && !has('event_finds') && has('harvest_runs') && psql('select count(*) from events') === ev);
psqlFile(f(`supabase/migrations/${M}.sql`)); psqlFile(f('supabase/migrations/20261227100000_event_watch.sql')); psqlFile(f('tools/discovery/release/organisers.sql')); ok('organisers', 'and it goes back on', psql(`select count(*) > 850 from organiser_directory`) === 't', psql('select count(*) from organiser_directory'));
psql(`notify pgrst, 'reload schema'`); for (const m of ['20261228100000_event_evidence', '20261228120000_time_and_menus']) psqlFile(f(`supabase/migrations/${m}.sql`));
finish('late rollbacks');
