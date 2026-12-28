// node tools/local-supabase/test-evidence.mjs
// LOCAL database, one transaction, always rolled back. Puts the database back to how it was before
// 20261228100000, loads the real RC2 events from the local release files, then: migrates, checks who
// is named as organiser / source / booking, the gate on publishing, the history, edits, expiry, the
// report, and that the rollback gives back every column exactly.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
const strip = (f) => fs.readFileSync(f, 'utf8').replace(/^(begin|commit);\s*$/gm, ''); const R = 'tools/discovery/release/'; const M = 'supabase/migrations/20261228100000_event_evidence.sql'; const B = 'supabase/rollbacks/20261228100000_event_evidence.rollback.sql';
const say = (k, s) => `select '${k}', (${s});`; const as = (role, s) => `set local role ${role}; ${s} reset role;`; const admin = `select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where is_admin limit 1), 'role', 'authenticated')::text, true);`; const reader = `select set_config('request.jwt.claims', '{"role":"service_role"}', true);`;
const refused = (k, s) => `do $x$ begin ${s}; perform set_config('t.${k}', 'allowed', true); exception when others then perform set_config('t.${k}', 'refused', true); end $x$; ${say(k, `select current_setting('t.${k}')`)}`;
const find = (url, extra) => { const o = { organiser_id: "(select id from organiser_directory where kind = 'agency' and status = 'listed' order by id limit 1)", source_url: `'${url}'`, title: "'Test find'", start_date: 'current_date + 9', evidence: "'page'", verdict: "'new'", level: "'high'", category: "'culture'", read_at: 'now()', extracted: "'{}'", ...extra }; return `insert into event_finds (${Object.keys(o).join(', ')}) values (${Object.values(o).join(', ')});`; };
const pub = (url, reason) => `select result from publish_finds(array(select id from event_finds where source_url = '${url}')${reason ? `, '${reason}'` : ''})`;
const sql = `\\set ON_ERROR_STOP 1
begin;
${strip(B)}
${strip('supabase/migrations/20261227100000_event_watch.sql').replace(/^insert into public.harvest_settings.*$/m, '')}
update profiles set is_admin = true where id = (select id from profiles order by created_at limit 1);
delete from saved_items where event_id is not null; delete from events; delete from event_finds; delete from organiser_directory;
${strip(`${R}organisers.sql`)} ${strip(`${R}events-verified.sql`)} ${strip(`${R}events-final-check.sql`)} ${strip(`${R}events-publish-final.sql`)}
create temp table before on commit drop as select md5(string_agg(to_jsonb(e)::text, '' order by e.id)) h, count(*) n from events e; create temp table finds_before on commit drop as select md5(string_agg(to_jsonb(e)::text, '' order by e.id)) h from event_finds e;
${strip(M)}
${say('events', 'select count(*) from events')} ${say('no_source', 'select count(*) from events where source_id is null or source_kind is null')}
${say('directory_as_organiser', "select count(*) from events e where source_kind = 'directory' and (organiser_id = source_id or organiser_name = source_name or booking_url is not null)")}
${say('own_site_has_organiser', "select count(*) from events where source_kind = 'organiser' and organiser_name is null")}
${say('from_directories', "select count(*) from events where source_kind = 'directory'")}
${say('content_untouched', "select count(*) from events e join event_finds h on h.event_id = e.id where e.title is distinct from h.title or e.price is distinct from h.price")}
${admin}
${find('t://ok', {})} ${say('clean_publishes', pub('t://ok'))}
${find('t://bad', { problems: "'{two_dates}'" })} ${say('problem_asks', pub('t://bad'))} ${say('reason_publishes', pub('t://bad', 'Called the hall'))}
${say('reason_kept', "select reason from event_decisions where source_url = 't://bad' and action = 'published'")}
${find('t://dir', { organiser_id: "(select id from organiser_directory where kind = 'listing' limit 1)", host_name: "'Nobody Known'" })} ${say('dir_publishes', pub('t://dir'))}
${say('dir_event', "select concat_ws('/', source_kind, organiser_name, organiser_id is null, booking_url is null) from events where source_url = 't://dir'")}
insert into venues (name, market, category, is_stub, city) values ('Salle Essai Unique', 'DZ', 'culture', false, 'Constantine');
${find('t://hall', { place: "'Salle  Éssai unique, Constantine'", city: "'Constantine'" })} ${say('hall_publishes', pub('t://hall'))} ${say('hall_reused', "select v.is_stub::text from events e join venues v on v.id = e.venue_id where source_url = 't://hall'")}
${find('t://edit', { price: '500' })} ${as('authenticated', "update event_finds set price = 700 where source_url = 't://edit';")} ${say('edit_kept', "select touched::text from event_finds where source_url = 't://edit'")}
${say('edit_logged', "select concat(action, changes -> 'price') from event_decisions where source_url = 't://edit' order by id desc limit 1")}
${refused('history_edit', "set local role authenticated; update event_decisions set reason = 'x'")} ${refused('history_erase', "set local role service_role; delete from event_decisions")}
${find('t://old', { start_date: 'current_date - 2' })} ${say('due', "select count(*) from event_finds where state = 'pending' and coalesce(end_date, start_date) < (now() at time zone 'Africa/Algiers')::date")} ${say('expired', 'select expire_finds()')} ${say('expired_publish', pub('t://old'))}
${say('report', "select (event_report(7) ?& array['done','waiting','problems','ahead','live','sources'])::text")}
${reader} update harvest_settings set enabled = true, auto_publish = true;
${find('t://auto', { problems: "'{return_unstated}'" })} ${find('t://stale', { read_at: "now() - interval '9 days'" })} ${find('t://sure', {})}
${say('auto_problem', pub('t://auto', 'pretend'))} ${say('auto_stale', pub('t://stale'))} ${say('auto_sure', pub('t://sure'))}
update harvest_settings set enabled = false; ${find('t://off', {})} ${refused('auto_off', "perform publish_finds(array(select id from event_finds where source_url = 't://off'))")}
set local "request.jwt.claims" to '{"role":"anon"}'; ${refused('visitor_history', 'set local role anon; perform count(*) from event_decisions')} ${refused('visitor_report', 'set local role anon; perform event_report(7)')} ${refused('visitor_publish', "set local role anon; perform publish_finds('{}')")} reset role;
delete from events where source_url like 't://%'; delete from event_finds where source_url like 't://%'; delete from venues where name = 'Salle Essai Unique';
${say('removal_logged', "select count(distinct source_url) from event_decisions where action = 'removed'")}
${strip(B)}
${say('undo_events', "select (md5(string_agg(to_jsonb(e)::text, '' order by e.id)) = (select h from before))::text from events e")} ${say('undo_finds', "select (md5(string_agg(to_jsonb(e)::text, '' order by e.id)) = (select h from finds_before))::text from event_finds e")}
${strip(M)} ${say('again', "select count(*) from events where source_kind is not null")}
rollback;`;
const r = spawnSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-X', '-U', 'postgres', '-qAt', '-F', '='], { input: sql, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) { console.error(r.stderr.split('\n').filter((l) => !/NOTICE/.test(l)).join('\n').slice(-1500)); process.exit(1); }
const got = Object.fromEntries(r.stdout.trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]).filter(([k]) => /^[a-z_]+$/.test(k)));
const want = { no_source: '0', directory_as_organiser: '0', own_site_has_organiser: '0', content_untouched: '0', clean_publishes: 'published', problem_asks: 'needs_reason', reason_publishes: 'published', reason_kept: 'Called the hall', dir_publishes: 'published', dir_event: 'directory/Nobody Known/t/t', hall_publishes: 'published', hall_reused: 'false', edit_kept: '{price}', edit_logged: 'edited[500, 700]', history_edit: 'refused', history_erase: 'refused', expired: got.due /* the real events in this test end one by one */, expired_publish: 'over', report: 'true', auto_problem: 'needs_person', auto_stale: 'needs_person', auto_sure: 'published', auto_off: 'refused', visitor_history: 'refused', visitor_report: 'refused', visitor_publish: 'refused', undo_events: 'true', undo_finds: 'true', again: got.events };
const bad = Object.entries(want).filter(([k, v]) => got[k] !== v); console.log(got); console.log(bad.length ? `FAILED: ${bad.map(([k, v]) => `${k} ${got[k]}, expected ${v}`).join('; ')}` : `evidence migration and undo: ${Object.keys(want).length} passed`); process.exit(bad.length ? 1 : 0);
