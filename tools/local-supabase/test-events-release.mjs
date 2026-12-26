// node tools/local-supabase/test-events-release.mjs
// Rehearses the release files on the LOCAL database, in one transaction that is always rolled back:
// organisers -> verified events (pending) -> the final check's corrections -> publish -> undo events -> undo organisers.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const R = 'tools/discovery/release/'; const strip = (f) => fs.readFileSync(R + f, 'utf8').replace(/^(begin|commit);\s*$/gm, ''); const n = Number(/(\d+) events, each/.exec(strip('events-verified.sql'))[1]);
const ok = Number(/<> (\d+) then/.exec(strip('events-final-check.sql'))[1]);
const say = (k, s) => `select '${k}', (${s});`; const visitor = (k, s) => `set local role anon; ${say(k, s)} reset role;`;
const sql = `\\set ON_ERROR_STOP 1
begin;
delete from events; delete from event_finds; delete from organiser_directory;
${say('venues_before', 'select count(*) from venues')}
${strip('organisers.sql')}
${say('organisers', 'select count(*) from organiser_directory')} ${say('with_trips', "select count(*) from organiser_directory where trips_to <> '{}'")}
${strip('events-verified.sql')}
${say('pending', "select count(*) from event_finds where state = 'pending'")} ${visitor('visible_before', 'select count(*) from events')}
${strip('events-verified.sql')}
${say('pending_twice', "select count(*) from event_finds")}
${strip('events-final-check.sql')}
${say('held', "select count(*) from event_finds where level = 'low'")}
-- one hall is already known here by name, long before this publish
insert into venues (name, market, category, is_stub, created_at) select distinct on (lower(btrim(place))) btrim(place), 'DZ', 'other', true, now() - interval '3 days' from event_finds where place is not null order by lower(btrim(place)) limit 1;
${say('venues_ready', 'select count(*) from venues')}
${strip('events-publish-final.sql')}
${say('published', 'select count(*) from events')} ${visitor('visible_after', 'select count(*) from events where visible_until > now()')}
${say('without_source', 'select count(*) from events where source_url is null or organiser_id is null or last_verified_at is null')}
insert into saved_items (user_id, event_id) select (select id from profiles limit 1), id from events order by start_time limit 1;
${say('held_public', "select count(*) from events e join event_finds f on f.source_url = e.source_url and f.start_date = (e.start_time at time zone 'Africa/Algiers')::date where f.level = 'low'")} ${say('no_description', 'select count(*) from events where description is null')} ${say('over', 'select count(*) from events where visible_until < now() + interval \'9 hours\'')}
${strip('events-final.rollback.sql')}
${say('left_saved', "select count(*) from events where status = 'cancelled'")} ${say('left_other', "select count(*) from events where status <> 'cancelled'")} ${say('finds_left', 'select count(*) from event_finds')}
delete from saved_items where event_id in (select id from events); update events set status = 'scheduled'; create temp table halls on commit drop as select v.id from venues v join events e on e.venue_id = v.id where v.is_stub and v.created_at = now(); delete from events; delete from venues where id in (select id from halls);
${strip('organisers.rollback.sql')}
${say('organisers_left', 'select count(*) from organiser_directory')} ${say('venues_after', 'select count(*) from venues')}
rollback;`;
const r = spawnSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-U', 'postgres', '-qAt', '-F', '='], { input: sql, encoding: 'utf8', maxBuffer: 1e8 });
if (r.status) { console.error(r.stderr.slice(-1500)); process.exit(1); }
const got = Object.fromEntries(r.stdout.trim().split('\n').map((l) => l.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, Number(v)])); console.log(got);
const want = { pending: n, pending_twice: n, visible_before: 0, held: n - ok, held_public: 0, no_description: 0, over: 0, published: ok, visible_after: ok, without_source: 0, left_saved: 1, left_other: 0, finds_left: 0, organisers_left: 0 };
const bad = Object.entries(want).filter(([k, v]) => got[k] !== v); if (got.venues_after !== got.venues_ready) bad.push(['venues_after', got.venues_ready]);
console.log(bad.length ? `FAILED: ${bad.map(([k, v]) => `${k} ${got[k]}, expected ${v}`).join('; ')}` : 'events release and undo: all passed'); process.exit(bad.length ? 1 : 0);
