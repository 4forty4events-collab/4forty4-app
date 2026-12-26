// Builds the organiser directory seed: config/organisers.json + every travel agency in the live
// catalogue (after the quality decisions) + agencies in the discovery store that have a site of
// their own. One organiser per site, Instagram account or name+town: branches are merged.
//   node scripts/organisers-seed.mjs   ->  data/events/organisers.{sql,rollback.sql,json}
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { groupOf } from '../lib/categories.mjs';
import { fold } from '../lib/inclusion.mjs';
const R = new URL('..', import.meta.url); const read = (p) => JSON.parse(fs.readFileSync(new URL(p, R), 'utf8'));
const db = new DatabaseSync(new URL('data/discovery.sqlite', R), { readOnly: true });
const live = read('data/quality/live.json'); const dec = new Map(read('data/quality/decisions.json').map((d) => [d.id, d]));
const SHARED = /facebook|instagram|linktr|google|wixsite|blogspot|wordpress|tiktok|youtube|wa\.me|business\.site/;
const site = (u) => { try { const x = new URL(u); return SHARED.test(x.host) ? null : x.host.replace(/^www\./, '').toLowerCase(); } catch { return null; } };
const nameKey = (n) => fold(n).replace(/\b(agence|agency|de|voyages?|travel|tourisme|tours?|et|and|sarl|eurl|spa)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ig = new Map(db.prepare("select place_id, venue_id, handle, evidence from ig_accounts where status in ('official_unverified','likely_official')").all().flatMap((r) => [[r.place_id, r.handle], [r.venue_id, r.handle]]).filter(([k]) => k));
const handle = (h) => { const x = String(h ?? '').toLowerCase().replace(/^@/, ''); return /^[a-z0-9._]{1,40}$/.test(x) && !['p', 'reel', 'explore'].includes(x) ? x : null; };
const trips = read('data/quality/audit/trips-to.json'); // offers-audit.mjs: where each agency's own site sells trips to
const out = []; const by = new Map(); let merged = 0;
function add(o) {
  const nk = nameKey(o.name); const keys = [o.website && site(o.website) && `s:${site(o.website)}`, o.instagram && `i:${o.instagram}`, nk.length >= 4 && `n:${nk}|${fold(o.city ?? '')}`].filter(Boolean);
  const hit = keys.map((k) => by.get(k)).find(Boolean); const t = hit ?? o;
  if (hit) { merged += 1; for (const f of ['website', 'instagram', 'phone', 'city', 'facebook']) if (!t[f] && o[f] && !(f === 'website' && site(o[f]) && by.has(`s:${site(o[f])}`)) && !(f === 'instagram' && by.has(`i:${o[f]}`))) t[f] = o[f]; t.venueIds = [...new Set([...t.venueIds, ...o.venueIds])]; t.tripsTo = [...new Set([...(t.tripsTo ?? []), ...(o.tripsTo ?? [])])]; t.sources.push(...o.sources.filter((s) => !t.sources.includes(s))); } else out.push(o);
  for (const k of keys) if (!by.has(k)) by.set(k, t);
}
for (const o of read('config/organisers.json').organisers) add({ ...o, venueIds: [], scan: o.scan ?? [], sources: [o.source], status: 'listed' });
const ok = (u) => (/^https?:\/\//.test(u ?? '') ? u.trim() : null); const fb = (u) => (/^https:\/\/([a-z-]+\.)?facebook\.com\//.test(u ?? '') ? u : null);
for (const v of live) {
  const d = dec.get(v.id); if (d?.decision === 'hide' || (d?.to ?? v.category) !== 'travel') continue;
  if (/\bvisas?\b/.test(fold(v.name)) && !/voyage|travel|tour/.test(fold(v.name))) continue; // paperwork, not trips
  const web = ok(v.website); const own = web && site(web) ? web : null;
  add({ name: v.name.trim(), kind: 'agency', city: v.city, website: own, facebook: fb(web), instagram: handle(v.contact_instagram ?? ig.get(v.id) ?? ig.get(v.google_place_id)), phone: v.contact_phone, types: ['tourism'], scan: [], venueIds: [v.id], tripsTo: trips[v.google_place_id] ?? [], sources: ['purday_catalogue'], status: 'listed' });
}
for (const p of db.prepare("select place_id, name, category, commune, phone, website, status from places where website is not null").all()) {
  if (groupOf(p.category) !== 'agency' || /CLOSED/i.test(p.status ?? '') || !ok(p.website) || !site(p.website)) continue;
  if (fold(p.name).match(/hadj|hajj|omra|visa|traduction/)) continue;
  // known only from a map listing: kept for the admin to confirm, never shown to visitors yet
  add({ name: p.name.trim().slice(0, 160), kind: 'agency', city: null, website: p.website, facebook: null, instagram: null, phone: null, types: ['tourism'], scan: [], venueIds: [], tripsTo: trips[p.place_id] ?? [], sources: ['own_website_lead'], status: 'unverified' });
}
// and the dated trips the event finder verified on their own pages
const finds = read('data/events/verified.json').filter((x) => !x.problems.length && !x.audience && x.organiser_kind === 'agency' && x.destination);
for (const x of finds) { const o = by.get(`s:${x.site}`); if (o) o.tripsTo = [...new Set([...(o.tripsTo ?? []), x.destination])]; }
const q = (v) => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`); const arr = (a, t = 'text') => (a.length ? `array[${a.map(q).join(',')}]::${t}[]` : `'{}'`);
const rows = out.map((o) => `(${['DZ', o.name, o.kind].map(q).join(',')},${arr(o.types)},${[o.city, o.instagram, o.facebook, o.website].map(q).join(',')},${arr(o.scan)},${q(o.phone)},${arr(o.venueIds, 'uuid')},${q(o.status)},${q(JSON.stringify(o.sources))}::jsonb,${arr((o.tripsTo ?? []).sort())})`);
const dir = new URL('data/events/', R); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(new URL('organisers.sql', dir), `-- Generated by organisers-seed.mjs. Needs migration 20261227100000. Safe to run twice.\nbegin;\ninsert into public.organiser_directory (market, name, kind, event_types, city, instagram, facebook, website, scan_urls, phone, venue_ids, status, sources, trips_to) values\n${rows.join(',\n')}\non conflict do nothing;\ncommit;\n`);
fs.writeFileSync(new URL('organisers.rollback.sql', dir), "-- Removes seeded organisers that no event or find refers to.\ndelete from public.organiser_directory o where not exists (select 1 from public.events e where e.organiser_id = o.id) and not exists (select 1 from public.event_finds h where h.organiser_id = o.id);\n");
fs.writeFileSync(new URL('organisers.json', dir), JSON.stringify(out, null, 1));
const n = (f) => out.filter(f).length;
console.log(JSON.stringify({ total: out.length, merged, listed: n((o) => o.status === 'listed'), unverified: n((o) => o.status !== 'listed'), withSite: n((o) => o.website), withInstagram: n((o) => o.instagram), withTrips: n((o) => o.tripsTo?.length), kinds: Object.fromEntries([...new Set(out.map((o) => o.kind))].map((k) => [k, n((o) => o.kind === k)])) }));
