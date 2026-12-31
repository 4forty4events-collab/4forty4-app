// Publish publication-ready destinations to the Purday catalogue (production venues).
//
// Safe to rerun:
//   - one row per google_place_id (the table's unique key); an existing id is never touched;
//   - a candidate is skipped when an existing venue lies within 80 m with a similar name
//     (pg_trgm similarity >= 0.45 on unaccented lower-case names), so earlier catalogue entries
//     are never duplicated or overwritten;
//   - category goes through the database's own resolve_category(); a candidate it files under
//     the hidden 'other' bucket is skipped (the product keeps agencies and admin listings out);
//   - every inserted venue gets venue_attributions rows (source, record id, licence per field).
// Published fields come only from open or first-party sources: name, position and category from
// Overture (CDLA-Permissive-2.0) or OpenStreetMap (ODbL-1.0); phone from Overture or the
// business's own website; website from Overture or the site itself; commune from the
// geoBoundaries outline (CC BY 4.0). Missing fields stay null: no photo, description, price,
// hours or rating is required or invented.
//
// `node run.mjs publish --dry` writes the SQL batches and a plan; `--apply` runs them through
// `npx supabase db query --linked` and logs every outcome to data/import/<batch>/log.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DATA } from './db.mjs';
import { inGeometry } from './geo.mjs';
import { phoneKey, nameSimilarity, tokens } from './normalize.mjs';
import { isDestination, distinct, setPlaceWords } from './dataset.mjs';

// Discovery place types -> the catalogue's canonical categories (lib/categories.js).
const CAFE = new Set(['cafe', 'tea_room', 'ice_cream', 'juice_bar', 'pastry_shop', 'bakery']);
export function catalogueCategory(kind, type) {
  switch (kind) {
    case 'food': return CAFE.has(type) ? 'cafe' : 'restaurant';
    case 'stay': return 'hotel';
    case 'culture': return 'culture';
    case 'outdoor': return 'outdoor';
    case 'entertainment': return 'entertainment';
    case 'nightlife': return 'nightlife';
    case 'shopping': return 'shopping';
    case 'sport_wellness': return type === 'spa_hammam' ? 'wellness' : 'sports';
    default: return null; // agencies and anything else: not published as venues
  }
}

const LICENCE = { overture: 'CDLA-Permissive-2.0', osm: 'ODbL-1.0', website: 'facts from the business\'s own website', geoboundaries: 'CC BY 4.0' };
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v == null || !Number.isFinite(+v) ? 'null' : String(+v));
const j = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
const SOCIAL = /facebook\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com\/|linktr\.ee|wa\.me|whatsapp/i;

export function buildCandidates(db, { log = console.log, agencies = false } = {}) {
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const ready = fs.readFileSync(path.join(DATA, 'exports', 'publication_ready.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const link = (src) => new Map(db.prepare(`select l.place_id, l.ref from links l where l.source = ?`).all(src).map((r) => [r.place_id, r.ref]));
  const ovtRef = link('overture'), osmRef = link('osm');
  const ovt = new Map(db.prepare('select id, name, category, lat, lng, websites, phones, socials, retrieved_at from overture_places').all().map((r) => [r.id, r]));
  const osm = new Map(db.prepare('select osm_id, name, category, lat, lng, tags, retrieved_at from osm_places').all().map((r) => [r.osm_id, r]));
  const enr = new Map(db.prepare("select place_id, url, phones, fetched_at from enrichment where status = 'ok'").all().map((r) => [r.place_id, r]));
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const st = { ready: ready.length, notVenueKind: 0, sameOpenRecord: 0, candidates: 0, withPhone: 0, withWebsite: 0, withCommune: 0, byCategory: {} };
  const seen = new Set(); const out = [];
  for (const r of ready) {
    const kind = r.fields.category.purday_kind, type = r.fields.category.place_type;
    const isAgency = agencies && kind === 'agency' && type === 'travel_agency';
    const cat = isAgency ? 'travel' : catalogueCategory(kind, type);
    if (!cat) { st.notVenueKind++; continue; }
    const src = r.fields.name.publishable_from; // overture | osm
    const ref = src === 'overture' ? ovtRef.get(r.place_id) : osmRef.get(r.place_id);
    const o = src === 'overture' ? ovt.get(ref) : osm.get(ref);
    if (!o || o.lat == null) continue;
    if (!distinct(o.name).size) { st.genericOpenName = (st.genericOpenName ?? 0) + 1; continue; } // 'tennis', 'Stade de football': not identifiable
    if (seen.has(`${src}:${ref}`)) { st.sameOpenRecord++; continue; } // two Google listings, one real place
    seen.add(`${src}:${ref}`);
    const e = enr.get(r.place_id);
    const ovPhones = src === 'overture' ? j(o.phones, []) : [];
    const sitePhones = e ? j(e.phones, []) : [];
    const phone = phoneKey(ovPhones[0] ?? '') ?? phoneKey(sitePhones[0] ?? '') ?? null;
    const phoneSrc = phoneKey(ovPhones[0] ?? '') ? 'overture' : phone ? 'website' : null;
    const ovSites = src === 'overture' ? j(o.websites, []).filter((u) => !SOCIAL.test(u)) : [];
    const website = ovSites[0] ?? (e && !SOCIAL.test(e.url) ? e.url : null);
    const websiteSrc = ovSites[0] ? 'overture' : website ? 'website' : null;
    const insta = src === 'overture' ? j(o.socials, []).find((u) => /instagram\.com\//i.test(u)) ?? null : null;
    const commune = communes.find((c) => inGeometry({ lat: o.lat, lng: o.lng }, c.g))?.name ?? null;
    const rec = {
      gid: r.place_id, name: o.name.trim(), raw_category: cat, lat: +o.lat.toFixed(7), lng: +o.lng.toFixed(7),
      address: commune, phone, website, instagram: insta,
      attributions: [
        { field: 'name', source: src, ref, licence: LICENCE[src], at: o.retrieved_at },
        { field: 'position', source: src, ref, licence: LICENCE[src], at: o.retrieved_at },
        { field: 'category', source: src, ref: `${ref} (${o.category ?? 'uncategorised'}; mapped by Purday)`, licence: LICENCE[src], at: o.retrieved_at },
        ...(commune ? [{ field: 'address', source: 'geoboundaries', ref: `commune: ${commune}`, licence: LICENCE.geoboundaries, at: null }] : []),
        ...(phone ? [{ field: 'phone', source: phoneSrc, ref: phoneSrc === 'overture' ? ref : e.url, licence: LICENCE[phoneSrc], at: phoneSrc === 'overture' ? o.retrieved_at : e.fetched_at }] : []),
        ...(website ? [{ field: 'website', source: websiteSrc, ref: websiteSrc === 'overture' ? ref : website, licence: LICENCE[websiteSrc], at: websiteSrc === 'overture' ? o.retrieved_at : e.fetched_at }] : []),
      ],
      photo_availability: r.photos.photo_availability,
      ...(isAgency ? { force_category: 'travel', description: agencyDescription(db, r.place_id) } : {}),
    };
    out.push(rec); st.candidates++; if (phone) st.withPhone++; if (website) st.withWebsite++; if (commune) st.withCommune++;
    st.byCategory[cat] = (st.byCategory[cat] ?? 0) + 1;
  }
  log(`publish: candidates ${JSON.stringify(st)}`);
  return { candidates: out, stats: st };
}

// One batch statement: inserts what is new, skips what exists, returns one row per candidate.
export function batchSql(rows, batchId) {
  const vals = rows.map((r) => `(${[q(r.gid), q(r.name), q(r.raw_category), num(r.lat), num(r.lng), q(r.address), q(r.phone), q(r.website), q(r.instagram), q(JSON.stringify(r.attributions)), q(r.force_category ?? null), q(r.description ?? null), num(r.dup_radius ?? (String(r.gid).startsWith('parentsite:') ? 600 : 80)), q(r.city ?? 'Algiers')].join(', ')})`).join(',\n');
  return `with c(gid, name, raw_category, lat, lng, address, phone, website, instagram, attrs, force_category, description, dup_radius, city) as (values
${vals}
), r as (
  select c.*, coalesce(c.force_category, public.resolve_category(c.raw_category, c.name)) as category,
    exists (select 1 from public.venues e where e.google_place_id = c.gid) as id_exists,
    (select e.id from public.venues e
      where e.location is not null
        and st_dwithin(e.location, st_setsrid(st_makepoint(c.lng, c.lat), 4326)::geography, c.dup_radius)
        -- a tenant's " – <parent>" suffix is Purday's, not part of its name
        -- distinctive words only: "Restaurant Zephyr" is not "Restaurant Orion"
        and similarity(btrim(regexp_replace(public.f_unaccent(lower(e.name)), '\\m(restaurant|resto|cafe|coffee|caf|hotel|pizzeria|snack|patisserie|boulangerie|salon|the|le|la|les|el|de|du|des|d|l)\\M', ' ', 'g')), btrim(regexp_replace(public.f_unaccent(lower(regexp_replace(c.name, ' – [^–]+$', ''))), '\\m(restaurant|resto|cafe|coffee|caf|hotel|pizzeria|snack|patisserie|boulangerie|salon|the|le|la|les|el|de|du|des|d|l)\\M', ' ', 'g'))) >= 0.45
        -- a tenant is not a duplicate of its parent complex: "Zephyr Orion Mall" (restaurant) vs "Orion Mall" (the mall)
        and (e.category = coalesce(c.force_category, public.resolve_category(c.raw_category, c.name))
             or similarity(btrim(regexp_replace(public.f_unaccent(lower(e.name)), '\\m(restaurant|resto|cafe|coffee|caf|hotel|pizzeria|snack|patisserie|boulangerie|salon|the|le|la|les|el|de|du|des|d|l)\\M', ' ', 'g')), btrim(regexp_replace(public.f_unaccent(lower(regexp_replace(c.name, ' – [^–]+$', ''))), '\\m(restaurant|resto|cafe|coffee|caf|hotel|pizzeria|snack|patisserie|boulangerie|salon|the|le|la|les|el|de|du|des|d|l)\\M', ' ', 'g'))) >= 0.8)
      limit 1) as near_dup
  from c
), ins as (
  insert into public.venues (google_place_id, name, category, address, city, market, latitude, longitude,
    contact_phone, website, contact_instagram, google_maps_url, source, is_stub, needs_review, tags, description)
  select gid, name, category, address, city, 'DZ', lat, lng, phone, website, instagram,
    case when gid like 'osm:%' or gid like 'parentsite:%' then null else 'https://www.google.com/maps/place/?q=place_id:' || gid end, 'discovery', false, false, '{}', description
  from r where not id_exists and near_dup is null and category <> 'other'
  on conflict (google_place_id) do nothing
  returning id, google_place_id
), att as (
  insert into public.venue_attributions (venue_id, field, source, source_ref, licence, retrieved_at)
  select ins.id, a->>'field', a->>'source', a->>'ref', a->>'licence', nullif(a->>'at', '')::timestamptz
  from ins join r on r.gid = ins.google_place_id, jsonb_array_elements(r.attrs::jsonb) a
  union all
  select ins.id, 'record', 'purday_discovery', ${q(batchId)}, null, now() from ins
  on conflict (venue_id, field) do nothing
  returning venue_id
)
select r.gid,
  case when ins.id is not null then 'inserted'
       when r.id_exists then 'skipped_existing_id'
       when r.near_dup is not null then 'skipped_near_duplicate'
       when r.category = 'other' then 'skipped_hidden_category'
       else 'skipped_conflict' end as outcome,
  coalesce(ins.id, r.near_dup) as venue_id, r.category,
  (select count(*) from att) as attribution_rows
from r left join ins on ins.google_place_id = r.gid;`;
}

// `supabase db query -o json` prints a login line before the JSON and an update notice after it.
export function parseCliJson(txt) {
  const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
  const a2 = txt.indexOf('['); const start = a2 >= 0 && (a < 0 || a2 < a) ? a2 : a;
  const end = start === a2 ? txt.lastIndexOf(']') : b;
  return JSON.parse(txt.slice(start, end + 1));
}

// What an agency publishes, in its own words' place: current packages from agency_packages
// (destination, price, what the price covers), with the source domain and check date. Null when
// nothing current was found: no description is invented.
const BASIS = { per_person: 'per person', per_person_double: 'per person in a double room', per_person_triple: 'per person in a triple room', per_person_double_or_triple: 'per person in a double or triple room', per_person_quadruple: 'per person in a quadruple room', single_room: 'single room', child: 'child', infant: 'infant', per_couple: 'per couple' };
export function agencyDescription(db, placeId) {
  const rows = db.prepare("select destination, price_dzd, price_basis, price_from, urls, built_at from agency_packages where place_id = ? and freshness = 'published' and destination is not null and price_dzd is not null and price_basis is not 'hotel_rate_unit_not_stated' order by mentions desc, price_dzd").all(placeId);
  if (!rows.length) return null;
  const seen = new Set(); const parts = [];
  for (const r of rows) { if (seen.has(r.destination)) continue; seen.add(r.destination); parts.push(`${r.destination}${r.price_from ? ' from' : ''} ${Math.round(r.price_dzd).toLocaleString('en-GB')} DA${r.price_basis && BASIS[r.price_basis] ? ` ${BASIS[r.price_basis]}` : ''}`); if (parts.length >= 6) break; }
  let host = ''; try { host = new URL(JSON.parse(rows[0].urls)[0]).hostname.replace(/^www\./, ''); } catch { /* none */ }
  return `Travel agency. Offers published${host ? ` on ${host}` : ''} (checked ${String(rows[0].built_at).slice(0, 10)}): ${parts.join('; ')}. Prices and dates can change; confirm with the agency.`;
}

// Tier 2: places Google lists with real activity (5+ reviews, or a phone and a review), located,
// a destination, a distinctive name, not a duplicate and not in the catalogue. Published fields are
// facts from the public listing (name, position, category, address, phone, website); no ratings,
// reviews, photos or descriptions from Google. Source recorded as google_maps per field.
export function buildGoogleCandidates(db, { log = console.log } = {}) {
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const P = new Map(db.prepare('select place_id, name, category, address, lat, lng, phone, phone_key, website, review_count, coord_flag, last_seen from places').all().map((r) => [r.place_id, r]));
  const st = { checked: 0, notDestination: 0, notLocated: 0, weakEvidence: 0, genericName: 0, wholesale: 0, sameSpotDuplicate: 0, candidates: 0, agencies: 0, byCategory: {} };
  const out = [];
  for (const tier of ['verified', 'partially_verified', 'needs_review']) {
    for (const l of fs.readFileSync(path.join(DATA, 'exports', `${tier}.jsonl`), 'utf8').split('\n')) {
      if (!l) continue; const r = JSON.parse(l); const p = P.get(r.place_id); st.checked++;
      const kind = r.fields.category.purday_kind, type = r.fields.category.place_type;
      if (!isDestination(kind, type, p.name)) { st.notDestination++; continue; }
      if (!['ok', 'shared_point'].includes(p.coord_flag)) { st.notLocated++; continue; }
      const rv = p.review_count ?? 0; if (!(rv >= 5 || (p.phone_key && rv >= 1))) { st.weakEvidence++; continue; }
      if (!distinct(p.name).size) { st.genericName++; continue; }
      if (/en gros|grossiste|v[êe]tements|wholesale/i.test(p.category ?? '')) { st.wholesale++; continue; }
      const isAgency = kind === 'agency' && type === 'travel_agency';
      const cat = isAgency ? 'travel' : catalogueCategory(kind, type); if (!cat) { st.notDestination++; continue; }
      const site = p.website && !SOCIAL.test(p.website) ? p.website : null;
      const insta = p.website && /instagram\.com\//i.test(p.website) ? p.website : null;
      const ref = r.place_id; const at = p.last_seen;
      const G = (field) => ({ field, source: 'google_maps', ref, licence: 'facts from a public Google Maps listing', at });
      out.push({ gid: r.place_id, name: p.name.trim(), raw_category: cat, lat: +p.lat.toFixed(7), lng: +p.lng.toFixed(7), address: p.address ?? null,
        phone: p.phone_key ?? null, website: site, instagram: insta, reviews: rv,
        attributions: [G('name'), G('position'), { ...G('category'), ref: `${ref} (${p.category ?? 'uncategorised'}; mapped by Purday)` }, ...(p.address ? [G('address')] : []), ...(p.phone_key ? [G('phone')] : []), ...(site ? [G('website')] : [])],
        ...(isAgency ? { force_category: 'travel', description: agencyDescription(db, r.place_id) } : {}) });
    }
  }
  // Same place listed twice by Google (within 80 m, similar names): keep the better-evidenced one.
  out.sort((a, b) => b.reviews - a.reviews); const cell = (x) => `${Math.round(x.lat / 0.001)}|${Math.round(x.lng / 0.0012)}`; const grid = new Map(); const kept = [];
  for (const c of out) {
    const [gy, gx] = cell(c).split('|').map(Number); let dup = false;
    for (let dy = -1; dy <= 1 && !dup; dy++) for (let dx = -1; dx <= 1 && !dup; dx++) for (const o of grid.get(`${gy + dy}|${gx + dx}`) ?? []) {
      const m = Math.hypot((o.lat - c.lat) * 111320, (o.lng - c.lng) * 89600); if (m < 80 && nameSimilarity(o.name, c.name) >= 0.85) { dup = true; break; }
    }
    if (dup) { st.sameSpotDuplicate++; continue; }
    (grid.get(cell(c)) ?? grid.set(cell(c), []).get(cell(c))).push(c); kept.push(c);
    st.candidates++; if (c.force_category) st.agencies++; st.byCategory[c.raw_category] = (st.byCategory[c.raw_category] ?? 0) + 1;
  }
  log(`publish (google tier): ${JSON.stringify(st)}`);
  return { candidates: kept, stats: st };
}

// Website-confirmed tier (lib/website-tier.mjs writes the file; this only reads it).
export function websiteCandidates(db, { log = console.log, file = 'website_confirmed.jsonl' } = {}) {
  let rows = []; try { rows = fs.readFileSync(path.join(DATA, 'exports', file), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { /* none yet */ }
  const seen = new Set(); const out = [];
  for (const r of rows) { if (seen.has(r.gid)) continue; seen.add(r.gid); out.push(r.agency ? { ...r, force_category: 'travel', description: agencyDescription(db, r.gid) } : r); }
  const st = { candidates: out.length, byCategory: {} }; for (const c of out) st.byCategory[c.raw_category] = (st.byCategory[c.raw_category] ?? 0) + 1;
  log(`publish (website tier): ${JSON.stringify(st)}`);
  return { candidates: out, stats: st };
}

// First-party (level B) candidates publish only after a person's review decision in
// data/firstparty/review.json: approve (optionally force_category / parent), reject or hold, with the reason.
function reviewed(x) {
  let rev = {}; try { rev = JSON.parse(fs.readFileSync(path.join(DATA, 'firstparty', 'review.json'), 'utf8')); } catch { /* nothing reviewed */ }
  const candidates = x.candidates.filter((r) => rev[r.gid]?.decision === 'approve').map((r) => {
    const d = rev[r.gid]; let out = d.force_category ? { ...r, force_category: d.force_category } : r;
    if (d.parent) out = { ...out, address: [d.parent, r.address].filter(Boolean).join(', '), attributions: [...out.attributions, { field: 'parent', source: 'website', ref: d.parent, licence: null, at: null }] };
    return out;
  });
  return { candidates, stats: { ...x.stats, approved: candidates.length, unreviewed: x.candidates.filter((r) => !rev[r.gid]).length } };
}

export function publish(db, { apply = false, tier = 'open', batchSize = 200, log = console.log, root = path.resolve(DATA, '..', '..', '..'), only = null } = {}) {
  let { candidates, stats } = tier === 'google' ? buildGoogleCandidates(db, { log }) : tier === 'website' ? websiteCandidates(db, { log }) : tier === 'tenant' ? websiteCandidates(db, { log, file: 'tenant_confirmed.jsonl' }) : tier === 'openpair' ? websiteCandidates(db, { log, file: 'open_pair.jsonl' }) : tier === 'firstparty' ? reviewed(websiteCandidates(db, { log, file: 'firstparty_B.jsonl' })) : tier === 'directory' ? ((x) => ({ ...x, candidates: x.candidates.map((r) => ({ ...r, force_category: r.force_category ?? r.raw_category })) }))(websiteCandidates(db, { log, file: 'parent_directory.jsonl' })) : buildCandidates(db, { log, agencies: tier === 'open+agencies' });
  if (only) candidates = candidates.filter((c) => only.includes(c.gid)); // hand-checked recoveries only
  const batchId = `discovery-algiers-${tier === 'open' ? '' : tier.replace('+', '-') + '-'}${new Date().toISOString().slice(0, 10)}`;
  const dir = path.join(DATA, 'import', batchId); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'candidates.jsonl'), candidates.map((c) => JSON.stringify(c)).join('\n') + '\n');
  const logFile = path.join(dir, 'log.jsonl');
  const done = new Set(); try { for (const l of fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean)) done.add(JSON.parse(l).gid); } catch { /* first run */ }
  const todo = candidates.filter((c) => !done.has(c.gid));
  const res = { batch: batchId, ...stats, alreadyLogged: done.size, todo: todo.length, outcomes: {} };
  for (let i = 0; i < todo.length; i += batchSize) {
    const part = todo.slice(i, i + batchSize); const f = path.join(dir, `part-${String(i / batchSize + 1).padStart(3, '0')}.sql`);
    fs.writeFileSync(f, batchSql(part, batchId));
    if (!apply) continue;
    const outTxt = execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['supabase', 'db', 'query', '--linked', '-o', 'json', '-f', path.relative(root, f).split(path.sep).join('/')], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, shell: process.platform === 'win32' });
    const parsed = parseCliJson(outTxt);
    const rows = Array.isArray(parsed) ? parsed : parsed.rows ?? [];
    if (rows.length !== part.length) throw new Error(`${path.basename(f)}: expected ${part.length} outcome rows, got ${rows.length}; stopping (rerun resumes from the log)`);
    for (const r of rows) { fs.appendFileSync(logFile, JSON.stringify({ gid: r.gid, outcome: r.outcome, venue_id: r.venue_id, category: r.category, at: new Date().toISOString() }) + '\n'); res.outcomes[r.outcome] = (res.outcomes[r.outcome] ?? 0) + 1; }
    log(`publish: ${path.basename(f)} -> ${JSON.stringify(res.outcomes)}`);
  }
  log(`publish: ${JSON.stringify(res)}`);
  return res;
}
