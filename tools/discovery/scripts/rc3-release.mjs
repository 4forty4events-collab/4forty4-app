// Writes the RC3 data changes as SQL files with their way back. Writes files only: applies nothing.
// Input (git-ignored): data/rc3/{queue,events,agencies-new,moments,not-theirs}.json, data/agencies/{profiles,directory}.json
//   node tools/discovery/scripts/rc3-release.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { handleOf, facebookOf } from '../../../lib/events/posts.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const load = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8')); const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`); const TAG = 'rc3 2026-12-26';
const write = (n, s) => fs.writeFileSync(path.join(root, 'release', n), s); const rows = (a, f) => a.map((x, i) => ` (${f(x, i === 0)})`).join(',\n');
const note = (field) => `insert into public.venue_attributions (venue_id, field, source, source_ref, licence, retrieved_at)\nselect id, '${field}', 'purday_review', why, null, now() from u\non conflict (venue_id, field) do update set source = excluded.source, source_ref = excluded.source_ref || ' | previous: ' || venue_attributions.source || ' ' || coalesce(venue_attributions.source_ref, ''), retrieved_at = excluded.retrieved_at;`;

// 1. the queue: hidden or moved with a reason, the rest confirmed. Curated and claimed places are never touched.
const queue = load('rc3/queue.json'); const by = (d) => queue.filter((x) => x.decision === d); const free = 'v.organizer_id is null and v.last_curated_at is null';
write('rc3-catalogue.sql', `-- NOT APPLIED. ${by('hide').length} hidden, ${by('move').length} moved, ${by('keep').length} kept (photos: rc3-photos.sql, which goes first). Nothing is deleted. Undo: rc3-catalogue.rollback.sql
begin;
create table if not exists public.rc3_venues_before as select id, is_stub, category, needs_review from public.venues where id in (${queue.map((x) => q(x.id)).join(',')});
alter table public.rc3_venues_before enable row level security; revoke all on public.rc3_venues_before from anon, authenticated;
create table if not exists public.rc3_notes_before as select a.* from public.venue_attributions a join public.rc3_venues_before b on b.id = a.venue_id where a.field in ('visibility', 'category', 'review');
alter table public.rc3_notes_before enable row level security; revoke all on public.rc3_notes_before from anon, authenticated;
with h(id, was, why) as (values
${rows(by('hide'), (x) => `${q(x.id)}::uuid, ${q(x.was)}, ${q(`${TAG} hidden (is_stub = true; record kept): ${x.why}`)}`)}),
u as (update public.venues v set is_stub = true, needs_review = false from h where v.id = h.id and not v.is_stub and v.category = h.was and ${free} returning v.id, h.why)
${note('visibility')}
with c(id, was, now_is, why) as (values
${rows(by('move'), (x) => `${q(x.id)}::uuid, ${q(x.was)}, ${q(x.to)}, ${q(`${TAG} ${x.to} (was ${x.was}): ${x.why}`)}`)}),
u as (update public.venues v set category = c.now_is, needs_review = false from c where v.id = c.id and v.category = c.was and ${free} returning v.id, c.why)
${note('category')}
with k(id, why) as (values
${rows(by('keep'), (x) => `${q(x.id)}::uuid, ${q(`${TAG} kept: ${x.why}`)}`)}),
u as (update public.venues v set needs_review = false from k where v.id = k.id and v.needs_review and ${free} returning v.id, k.why)
${note('review')}
commit;
`);
write('rc3-catalogue.rollback.sql', `begin;
update public.venues v set is_stub = b.is_stub, category = b.category, needs_review = b.needs_review from public.rc3_venues_before b where v.id = b.id and v.last_curated_at is null;
delete from public.venue_attributions where source_ref like '${TAG}%';
insert into public.venue_attributions select n.* from public.rc3_notes_before n join public.venues v on v.id = n.venue_id on conflict (venue_id, field) do nothing;
drop table public.rc3_venues_before; drop table public.rc3_notes_before;
commit;
`);

// 2. facts the first reading missed on events that are live
const ev = load('rc3/events.json'); const set = (s) => [s.price ? `price = ${s.price}, currency = 'DZD', price_dzd = ${s.price}` : null, s.free ? `price = 0, currency = 'DZD', price_dzd = 0, is_free = true` : null, s.end ? `end_time = ('${s.end}'::date + 1)::timestamp at time zone 'Africa/Algiers', duration_days = ${s.days}` : null].filter(Boolean).join(', ');
write('rc3-events.sql', `-- NOT APPLIED. ${ev.length} live events: a price, free entry or last day their own page states. Undo: rc3-events.rollback.sql\nbegin;\ncreate table if not exists public.rc3_events_before as select id, price, currency, price_dzd, is_free, end_time, duration_days from public.events where id in (${ev.map((x) => q(x.id)).join(',')});\nalter table public.rc3_events_before enable row level security; revoke all on public.rc3_events_before from anon, authenticated;\n${ev.map((x) => `update public.events set ${set(x.set)} where id = ${q(x.id)} and ${x.set.end ? 'duration_days = ' + (x.set.days - 1) : 'price is null'};`).join('\n')}\ncommit;\n`);
write('rc3-events.rollback.sql', `begin;\nupdate public.events e set price = b.price, currency = b.currency, price_dzd = b.price_dzd, is_free = b.is_free, end_time = b.end_time, duration_days = b.duration_days from public.rc3_events_before b where e.id = b.id;\ndrop table public.rc3_events_before;\ncommit;\n`);

// 3. agencies: profiles their own websites link to, and ones found by search (kept out of the public directory until a person looks)
const NOT = new Set(load('rc3/not-theirs.json')); const dir = load('agencies/directory.json'); const taken = new Set(dir.map((d) => d.instagram).filter(Boolean)); const profiles = Object.entries(load('agencies/profiles.json')); const uses = {}; for (const [, p] of profiles) if (p.instagram) uses[p.instagram.value] = (uses[p.instagram.value] ?? 0) + 1;
const own = profiles.map(([id, p]) => { const had = dir.find((d) => d.id === id); if (!had) return null; const ig = p.instagram?.sure >= 0.9 && !NOT.has(p.instagram.value) && uses[p.instagram.value] === 1 ? handleOf(p.instagram.value) : null; const fb = p.facebook?.sure >= 0.9 ? facebookOf(p.facebook.value) : null;
  return { id, ig: had.instagram || taken.has(ig) ? null : ig, fb: had.facebook ? null : fb, phone: had.phone ? null : p.phone, email: p.email, sure: Math.max(ig ? p.instagram.sure : 0, fb ? p.facebook.sure : 0) || null, site: p.site }; }).filter((x) => x && (x.ig || x.fb || x.phone || x.email));
const fresh = load('rc3/agencies-new.json').filter((a) => !taken.has(a.instagram) && !own.some((o) => (a.instagram && o.ig === a.instagram) || (a.facebook && o.fb?.toLowerCase() === a.facebook.toLowerCase())));
write('rc3-agencies.sql', `-- NOT APPLIED. Needs migration 20261228100000. ${own.length} known agencies gain contacts from their own website; ${fresh.length} found by search are added, not public. Nobody is watched or contacted. Undo: rc3-agencies.rollback.sql
begin;
create table if not exists public.rc3_agencies_before as select id, instagram, facebook, phone, email, confidence, found_via, verification from public.organiser_directory where id in (${own.map((x) => q(x.id)).join(',')});
alter table public.rc3_agencies_before enable row level security; revoke all on public.rc3_agencies_before from anon, authenticated;
update public.organiser_directory o set instagram = coalesce(o.instagram, case when not exists (select 1 from public.organiser_directory t where t.market = 'DZ' and t.instagram = a.ig) then a.ig end), facebook = coalesce(o.facebook, a.fb), phone = coalesce(o.phone, a.phone), email = coalesce(o.email, a.email), confidence = coalesce(a.sure, o.confidence), found_via = coalesce(o.found_via, 'linked from its own website'), verification = case when a.sure >= 0.9 then 'likely' else o.verification end
from (values
${rows(own, (x, first) => `${q(x.id)}${first ? '::uuid' : ''}, ${q(x.ig)}${first ? '::text' : ''}, ${q(x.fb)}${first ? '::text' : ''}, ${q(x.phone)}${first ? '::text' : ''}, ${q(x.email)}${first ? '::text' : ''}, ${x.sure ?? 'null'}${first ? '::numeric' : ''}`)}) a(id, ig, fb, phone, email, sure) where o.id = a.id;
insert into public.organiser_directory (market, name, kind, event_types, city, instagram, facebook, status, sources, found_via, confidence)
select 'DZ', n.name, n.kind, array['tourism']::text[], n.city, n.ig, n.fb, 'unverified', '["${TAG}"]'::jsonb, n.via, 0.5 from (values
${rows(fresh, (a, first) => [a.name, a.kind, a.city, a.instagram, a.facebook, a.via].map((v) => `${q(v)}${first ? '::text' : ''}`).join(', '))}) n(name, kind, city, ig, fb, via)
where not exists (select 1 from public.organiser_directory t where t.market = 'DZ' and (t.instagram = n.ig or lower(t.facebook) = lower(n.fb))) on conflict do nothing;
commit;
`);
write('rc3-agencies.rollback.sql', `begin;\nupdate public.organiser_directory o set instagram = b.instagram, facebook = b.facebook, phone = b.phone, email = b.email, confidence = b.confidence, found_via = b.found_via, verification = b.verification from public.rc3_agencies_before b where o.id = b.id;\n-- ours alone go; one that an event, a find or a post already points at stays, hidden\ndelete from public.organiser_directory o where o.sources = '["${TAG}"]'::jsonb and not exists (select 1 from public.events e where e.organiser_id = o.id) and not exists (select 1 from public.event_finds f where f.organiser_id = o.id) and not exists (select 1 from public.agency_posts p where p.organiser_id = o.id);\nupdate public.organiser_directory set status = 'hidden' where sources @> '["${TAG}"]'::jsonb;\ndrop table public.rc3_agencies_before;\ncommit;\n`);

// 4. where each menu came from and when it was read; what a place's own site says about its evenings and mornings
const moments = load('rc3/moments.json');
write('rc3-places.sql', `-- NOT APPLIED. Needs migration 20261228120000. The source of every menu we hold, and ${moments.length} places whose own site says something about the time of day. Undo: rc3-places.rollback.sql
begin;
update public.venues v set menu_source = case when v.menu_status = 'manual' then 'typed' when a.source = 'instagram' then 'own_social' when a.source = 'website' then 'own_site' else 'listing' end,
  menu_checked_at = a.retrieved_at, menu_confidence = case when v.menu_status = 'manual' then null when v.menu_url ilike '%old%' then 0.5 when a.source = 'website' then 0.9 else 0.8 end
from public.venues w left join public.venue_attributions a on a.venue_id = w.id and a.field = 'menu' where w.id = v.id and v.menu is not null and v.menu_source is null;
update public.venues v set moments = m.moments from (values
${rows(moments, (x) => `${q(x.id)}::uuid, ${q(JSON.stringify(x.m))}::jsonb`)}) m(id, moments) where v.id = m.id and v.moments is null;
commit;
`);
write('rc3-places.rollback.sql', `begin;\nupdate public.venues set menu_source = null, menu_checked_at = null, menu_confidence = null where menu_source is not null;\nupdate public.venues set moments = null where id in (${moments.map((x) => q(x.id)).join(',')});\ncommit;\n`);
console.log({ hide: by('hide').length, move: by('move').length, keep: by('keep').length, events: ev.length, ownSite: own.length, instagram: own.filter((x) => x.ig).length, facebook: own.filter((x) => x.fb).length, phone: own.filter((x) => x.phone).length, email: own.filter((x) => x.email).length, fresh: fresh.length });
