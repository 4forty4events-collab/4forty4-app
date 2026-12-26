// node tools/discovery/scripts/events-release.mjs
// The verified events, as SQL to review. Writes tools/discovery/release/ (not in git), applies nothing.
//   events-verified.sql           adds them as pending finds under their organiser (nothing public)
//   events-publish.sql            publishes exactly those, the way the admin screen does
//   events-verified.rollback.sql  takes back exactly those
//   events-verified.md            the list to read before saying yes
import fs from 'node:fs';
const R = 'tools/discovery/'; const today = new Date().toISOString().slice(0, 10); const all = JSON.parse(fs.readFileSync(`${R}data/events/verified.json`, 'utf8'));
const L = all.filter((x) => !x.problems.length && !x.audience && x.level === 'high' && x.verdict === 'new' && (x.end_date ?? x.start_date) >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
const q = (v) => (v == null ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`); const arr = (a) => (a?.length ? `array[${a.map(q).join(',')}]::text[]` : `'{}'::text[]`);
const F = ['source_url', 'title', 'description', 'category', 'start_date', 'end_date', 'start_time', 'end_time', 'city', 'destination', 'place', 'address', 'price', 'currency', 'host_name', 'event_status', 'evidence', 'verdict', 'level', 'confidence'];
const T = { start_date: 'date', end_date: 'date', price: 'numeric', confidence: 'numeric' }; const keys = `(values\n ${L.map((x) => `(${q(x.source_url)}, ${q(x.start_date)}::date)`).join(',\n ')}) as k(source_url, start_date)`;
fs.writeFileSync(`${R}release/events-verified.sql`, `-- NOT APPLIED. ${L.length} events, each read twice on the organiser's own page on ${L[0].checked_at.slice(0, 10)}. Pending only: nothing becomes public.
-- Needs migration 20261227100000 and organisers.sql. Safe to run twice.
begin;
with f(site, ${F.join(', ')}, reasons, notes, last_seen) as (values
 ${L.map((x) => `(${q(x.site)}, ${F.map((k) => (T[k] ? `${q(x[k])}::${T[k]}` : `${q(x[k])}::text`)).join(', ')}, ${arr(x.reasons)}, ${arr(x.notes)}, ${q(x.checked_at)}::timestamptz)`).join(',\n ')})
insert into public.event_finds (organiser_id, ${F.join(', ')}, reasons, notes, last_seen)
select o.id, ${F.map((k) => `f.${k}`).join(', ')}, f.reasons, f.notes, f.last_seen from f
join lateral (select id from public.organiser_directory d where d.market = 'DZ' and public.site_key(d.website) = f.site order by d.status = 'listed' desc, d.created_at limit 1) o on true
on conflict (source_url, start_date) do nothing;
commit;\n`);
fs.writeFileSync(`${R}release/events-publish.sql`, `-- NOT APPLIED. Makes those events public through publish_finds(), signed as the first administrator,
-- exactly as pressing Publish on the Find events screen does. Anything over by then is skipped.
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where is_admin order by created_at limit 1), 'role', 'authenticated')::text, true);
select result, count(*) from public.publish_finds(array(select h.id from public.event_finds h join ${keys} using (source_url, start_date) where h.state = 'pending')) group by 1;
commit;\n`);
fs.writeFileSync(`${R}release/events-verified.rollback.sql`, `-- Takes back exactly those events. One that somebody saved, planned or wrote about is hidden (cancelled), not deleted.
begin;
create temp table gone on commit drop as select h.id as find, h.event_id, e.venue_id, h.reviewed_at from public.event_finds h join ${keys} using (source_url, start_date) left join public.events e on e.id = h.event_id;
create temp table used on commit drop as select event_id from gone where event_id is not null and (${['saved_items', 'collection_items', 'trip_items', 'trip_candidates', 'reviews', 'posts', 'questions'].map((t) => `exists (select 1 from public.${t} x where x.event_id = gone.event_id)`).join(' or ')});
update public.events set status = 'cancelled' where id in (select event_id from used);
delete from public.event_finds where id in (select find from gone);
delete from public.events where id in (select event_id from gone where event_id is not null and event_id not in (select event_id from used));
-- only the hidden hall names that this very publish created
delete from public.venues v using gone where v.id = gone.venue_id and v.is_stub and v.created_at = gone.reviewed_at and not exists (select 1 from public.events e where e.venue_id = v.id);
commit;\n`);
const d = (x) => `${x.start_date}${x.end_date && x.end_date !== x.start_date ? ` → ${x.end_date}` : ''}${x.start_time ? ` ${x.start_time}` : ''}`; const cell = (t) => String(t ?? '').replace(/\|/g, '/');
fs.writeFileSync(`${R}release/events-verified.md`, `# ${L.length} verified events, ready to review\n\nEach was read twice on its own page; title and date were visible there. Nothing is published.\n\n| When | What | Where | Price | Organiser | Page |\n|---|---|---|---|---|---|\n${L.map((x) => `| ${d(x)} | ${cell(x.title)} | ${cell([x.place, x.city ?? x.destination].filter(Boolean).join(', '))} | ${x.price == null ? '' : `${x.price} ${x.currency ?? ''}`} | ${cell(x.host_name ?? x.organiser)} | ${x.source_url} |`).join('\n')}\n`);
console.log(`${L.length} events, ${L[0].start_date} to ${L.at(-1).start_date}; left out: ${all.length - L.length}`);
