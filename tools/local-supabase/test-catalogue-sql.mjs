// node tools/local-supabase/test-catalogue-sql.mjs
// Rehearses the catalogue SQL and its undo on the LOCAL database, inside one transaction that is
// always rolled back: loads the public catalogue copy, applies, checks, undoes, checks again.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const Q = 'tools/discovery/data/quality/'; const strip = (f) => fs.readFileSync(Q + f, 'utf8').replace(/^(begin|commit);\s*$/gm, '');
const live = JSON.parse(fs.readFileSync(`${Q}live.json`, 'utf8')).map((v) => ({ id: v.id, name: v.name, category: v.category, address: v.address, city: v.city, latitude: v.latitude, longitude: v.longitude, last_curated_at: v.last_curated_at, needs_review: v.needs_review ?? false, source: v.source, cover_image_url: v.cover_image_url }));
const covers = JSON.parse(fs.readFileSync(`${Q}covers-reviewed.json`, 'utf8')); const release = (f) => strip(`../../release/${f}`).replace(/create temp table c on commit drop/, 'drop table if exists c; create temp table c on commit drop');
const dec = JSON.parse(fs.readFileSync(`${Q}decisions.json`, 'utf8')); const count = (f) => dec.filter(f).length;
const snap = (t) => `create temp table ${t} on commit drop as select id, category, city, is_stub, needs_review, cover_image_url from venues where id in (select id from live_in);`;
const sql = `\\set ON_ERROR_STOP 1
begin;
create temp table live_in on commit drop as select * from json_to_recordset($live$${JSON.stringify(live)}$live$::json) as x(id uuid, name text, category text, address text, city text, latitude float8, longitude float8, last_curated_at timestamptz, needs_review boolean, source text, cover_image_url text);
insert into venues (id, name, category, address, city, latitude, longitude, last_curated_at, needs_review, source, cover_image_url, market, is_stub) select id, name, category, address, city, latitude, longitude, last_curated_at, needs_review, source, cover_image_url, 'DZ', false from live_in on conflict (id) do nothing;
${snap('was')}
select 'loaded_same_category', count(*) from was join live_in l using (id) where was.category = l.category;
${strip('apply.sql')}
${release('covers.sql')}
${snap('after')}
select 'hidden', count(*) from after where is_stub;
select 'recategorised', count(*) from after a join was w using (id) where a.category <> w.category;
select 'towns', count(*) from after a join was w using (id) where a.city is distinct from w.city;
select 'flagged', count(*) from after a join was w using (id) where a.needs_review and not w.needs_review;
select 'curated_touched', count(*) from after a join was w using (id) join live_in l using (id) where l.last_curated_at is not null and (a.is_stub, a.category, a.needs_review) is distinct from (w.is_stub, w.category, w.needs_review);
select 'rows_lost', (select count(*) from was) - (select count(*) from after);
select 'covers_changed', count(*) from after a join was w using (id) where a.cover_image_url is distinct from w.cover_image_url;
${release('covers.rollback.sql')}
${strip('rollback.sql')}
${snap('undone')}
select 'not_restored', count(*) from undone u join was w using (id) where (u.is_stub, u.category, u.city, u.cover_image_url) is distinct from (w.is_stub, w.category, w.city, w.cover_image_url) or (u.needs_review and not w.needs_review);
rollback;`;
const r = spawnSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-U', 'postgres', '-qAt', '-F', '='], { input: sql, encoding: 'utf8', maxBuffer: 1e8 });
if (r.status) { console.error(r.stderr.slice(-1500)); process.exit(1); }
const got = Object.fromEntries(r.stdout.trim().split('\n').map((l) => l.split('=')).map(([k, v]) => [k, Number(v)])); console.log(got);
const want = { loaded_same_category: live.length, hidden: count((d) => d.decision === 'hide'), recategorised: count((d) => d.to && d.decision !== 'hide'), covers_changed: covers.length, curated_touched: 0, rows_lost: 0, not_restored: 0 };
const bad = Object.entries(want).filter(([k, v]) => got[k] !== v); console.log(bad.length ? `FAILED: ${bad.map(([k, v]) => `${k} ${got[k]}, expected ${v}`).join('; ')}` : 'catalogue SQL and undo: all passed'); process.exit(bad.length ? 1 : 0);
