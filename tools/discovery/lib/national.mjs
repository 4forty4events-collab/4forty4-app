// The same engine for every province of Algeria. Google Maps finds; Overture and OpenStreetMap say
// where to look, confirm what was found and add what Google did not return.
//
//   seed      every Overture place in the country (one read), sorted into the 48 provinces
//   plan      circles only where people actually go out, so a province of 80,000 km² is not swept as if
//             it were a city: 2.5 km circles over towns, 12 km circles over the coast and the sights
//   discover  the existing loop (resumable, splits full circles, stops at data/STOP)
//   confirm   every listing against the open records: same name, same kind, same place
//   coverage  what each province holds, by kind, and what is still missing; `refresh` queues old searches again
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
import { DATA, ROOT, tx } from './db.mjs'; import { bboxOf, hexCircles, inGeometry, metres, centroidOf } from './geo.mjs'; import { GeoIndex, LOCATED } from './quality.mjs';
import { phoneKey, tokens, addPlaceWords, nameSimilarity } from './normalize.mjs'; import { typeFromCategory, typeFromName, kindOfType } from './taxonomy.mjs'; import { namesAgree, kindsAgree, isDestination, distinct, setPlaceWords } from './dataset.mjs'; import { catalogueCategory, batchSql } from './publish.mjs';

export const RELEASE = process.env.OVERTURE_RELEASE ?? '2026-12-16.0'; const DIR = path.join(DATA, 'national'); const SEED = path.join(DIR, 'overture-dz.jsonl');
export const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f\u200e\u200f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const config = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'national.json'), 'utf8'));
export const provinces = () => JSON.parse(fs.readFileSync(path.join(DATA, 'boundaries', 'DZA-ADM1.geojson'), 'utf8')).features.map((f) => ({ id: slug(f.properties.shapeName), name: f.properties.shapeName.replace(/[\u200e\u200f]/g, ''), geometry: f.geometry, box: bboxOf(f.geometry) }));
const inBox = (p, b) => p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng;

// The kind of place, from the category a source gives and, when that says nothing, from its name.
// Google answers in French; Overture and OpenStreetMap write English, which the French rules miss for sights and parks.
const OPEN = { historic_site: ['culture', 'historic_site'], landmark_and_historical_building: ['culture', 'historic_site'], historical_landmark: ['culture', 'historic_site'], archaeological_site: ['culture', 'historic_site'], ruins: ['culture', 'historic_site'], castle: ['culture', 'historic_site'], fort: ['culture', 'historic_site'], monument: ['culture', 'historic_site'], memorial: ['culture', 'historic_site'], attraction: ['culture', 'tourist_attraction'], tourist_attraction: ['culture', 'tourist_attraction'], gallery: ['culture', 'art_gallery'], arts_centre: ['culture', 'cultural_centre'], cultural_center: ['culture', 'cultural_centre'], movie_theater: ['culture', 'cinema'],
  park: ['outdoor', 'park'], garden: ['outdoor', 'park'], botanical_garden: ['outdoor', 'park'], national_park: ['outdoor', 'forest'], nature_reserve: ['outdoor', 'forest'], viewpoint: ['outdoor', 'viewpoint'], scenic_viewpoint: ['outdoor', 'viewpoint'], waterfall: ['outdoor', 'lake_dam'], lake: ['outdoor', 'lake_dam'], hiking_trail: ['outdoor', 'hiking_trail'], beach_resort: ['outdoor', 'beach'], amusement_park: ['entertainment', 'amusement_park'], theme_park: ['entertainment', 'amusement_park'], water_park: ['entertainment', 'amusement_park'], amusement_arcade: ['entertainment', 'game_room'], bowling_alley: ['entertainment', 'bowling'], escape_game: ['entertainment', 'escape_game'],
  dance_club: ['nightlife', 'lounge_bar'], music_venue: ['nightlife', 'lounge_bar'], dessert_shop: ['food', 'pastry_shop'], ice_cream_shop: ['food', 'ice_cream'], bakery: ['food', 'bakery'], lodging: ['stay', 'hotel'], resort: ['stay', 'hotel'] };
export function kindOf(category, name) {
  const o = OPEN[category]; if (o) return { kind: o[0], type: o[1] };
  const t = typeFromCategory(String(category ?? '').replace(/_/g, ' ')); if (t?.kind) return { kind: t.kind, type: t.type };
  if (category && !/^(geographic_entities|arts_and_entertainment|sports_and_recreation|yes)$/.test(category)) return null; // a clear category of another trade is not overruled by a word in the name
  const n = typeFromName(name ?? ''); const type = n?.type ?? (typeof n === 'string' ? n : null); const kind = n?.kind ?? (type ? kindOfType(type) : null); return kind ? { kind, type } : null;
}
const ORDINARY = new Set(['fast_food', 'pizzeria', 'bakery', 'gym', 'game_room', 'juice_bar', 'kids_play', 'apart_hotel', 'market', 'swimming_pool', 'sports_complex', 'football_pitch', 'stadium']); // useful, rarely the reason to go out
const OUT = new Set(['food', 'culture', 'outdoor', 'entertainment', 'nightlife', 'stay', 'sport_wellness']);

export function seed(db, { log = console.log } = {}) {
  if (!fs.existsSync(SEED)) throw new Error(`run python national_seed.py ${RELEASE} data/national/overture-dz.jsonl first`);
  const P = provinces(); const rows = fs.readFileSync(SEED, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); const n = {}; let none = 0;
  tx(db, () => { const have = new Set(db.prepare("select distinct region_id r from overture_places where region_id = 'algiers'").all().map((x) => x.r)); db.exec("delete from overture_places where region_id <> 'algiers'");
    const up = db.prepare('insert or replace into regions(id, name, geometry) values (?,?,?)'); for (const p of P) up.run(p.id, p.id === 'algiers' ? 'Algiers (wilaya 16)' : p.name, JSON.stringify(p.geometry));
    const ins = db.prepare("insert or ignore into overture_places(id, name, category, lat, lng, websites, phones, socials, sources, confidence, region_id, retrieved_at) values (?,?,?,?,?,?,?,?,?,?,?,datetime('now'))");
    for (const x of rows) { const p = P.find((r) => inBox(x, r.box) && inGeometry(x, r.geometry)); if (!p) { none += 1; continue; } if (have.has(p.id)) continue; if (x.operating_status === 'permanently_closed') continue; n[p.id] = (n[p.id] ?? 0) + 1; ins.run(x.id, x.name, x.cat ?? x.basic_category, x.lat, x.lng, JSON.stringify(x.websites ?? []), JSON.stringify(x.phones ?? []), JSON.stringify(x.socials ?? []), JSON.stringify(x.sources ?? []), x.confidence, p.id); }
  }); log(`seed: ${rows.length} Overture places in Algeria, ${none} on no province outline (coast), ${JSON.stringify(n)}`); return { rows: rows.length, none, n };
}

// Circles of a province: `near` where at least `min` open-data outing places stand together, `wide` wherever any does.
export function circles(geometry, places, { near = 2500, wide = 12000, min = 6 } = {}) {
  const pts = places.filter((p) => p.lat != null); const idx = new GeoIndex(pts); const cover = (r, need) => { const taken = new Set(); const all = []; const box = new Map();
    // Greedy: the fullest circle first, centred on a real place, then what it left uncovered.
    const cell = r / 111000; for (const p of pts) { const k = `${Math.floor(p.lat / cell)}:${Math.floor(p.lng / cell)}`; (box.get(k) ?? box.set(k, []).get(k)).push(p); }
    for (const [, L] of [...box].sort((a, b) => b[1].length - a[1].length)) { const left = L.filter((p) => !taken.has(p)); if (!left.length) continue; const c = { lat: left.reduce((s, p) => s + p.lat, 0) / left.length, lng: left.reduce((s, p) => s + p.lng, 0) / left.length }; const got = r > 5000 ? pts.filter((p) => Math.abs(p.lat - c.lat) < 0.12 && metres(p, c) <= r) : idx.near(c, r).map(([p]) => p); const fresh = got.filter((p) => !taken.has(p)); if (fresh.length < need) continue; got.forEach((p) => taken.add(p)); all.push({ ...c, n: got.length }); } return all; };
  return { near: cover(near, min), wide: cover(wide, 1) };
}

// Breadth first: a term's busiest circle in every province before any province's second one, so an interrupted run
// leaves the whole country begun rather than one city finished. The cities Purday already offers have a head start.
export const orderOf = (p, i, rank, firsts) => p * 1e6 + (Math.min(i, 90) + (rank > firsts ? 3 : 0)) * 1000 + rank * 10;

export function plan(db, { only = null, maxP = 3, log = console.log } = {}) {
  const cfg = config(); const P = provinces().filter((p) => p.id !== 'algiers' && (!only || only.includes(p.id))); const first = cfg.first.map(slug); const adm3 = JSON.parse(fs.readFileSync(path.join(DATA, 'boundaries', 'DZA-ADM3.geojson'), 'utf8')).features.map((f) => ({ name: f.properties.shapeName, g: f.geometry, c: centroidOf(f.geometry) })).filter((x) => x.c); const out = {};
  for (const p of P) { const open = db.prepare('select name, category, lat, lng from overture_places where region_id = ?').all(p.id).map((o) => ({ ...o, k: kindOf(o.category, o.name) })).filter((o) => o.k && OUT.has(o.k.kind)); const C = circles(p.geometry, open); const rank = first.includes(p.id) ? first.indexOf(p.id) : first.length + 1; const sea = open.some((o) => o.k.type === 'beach');
    const communes = adm3.filter((c) => inGeometry(c.c, p.geometry)); const of = (pt) => communes.find((c) => inGeometry(pt, c.g))?.name ?? null; let jobs = 0;
    tx(db, () => { const ic = db.prepare('insert or ignore into communes(region_id, name, geometry, lat, lng) values (?,?,?,?,?)'); if (!db.prepare('select 1 from communes where region_id = ?').get(p.id)) for (const c of communes) ic.run(p.id, c.name, JSON.stringify(c.g), c.c.lat, c.c.lng);
      const kw = db.prepare('insert into keywords(category, term, lang, priority) values (?,?,?,?) on conflict(term) do nothing'); const kid = db.prepare('select id from keywords where term = ?'); const cs = db.prepare('insert into cells(region_id, lat, lng, radius_m, level, commune) values (?,?,?,?,0,?)'); const near = db.prepare('select id, lat, lng from cells where region_id = ? and level = 0 and radius_m = ?'); const ij = db.prepare("insert or ignore into jobs(cell_id, keyword_id, priority, status) values (?,?,?,'pending')");
      for (const [list, r, terms] of [[C.near, 2500, cfg.near], [C.wide, 12000, cfg.wide]]) { const have = near.all(p.id, r).filter((h) => !db.prepare("select 1 from jobs where cell_id = ? and error = 'parked' limit 1").get(h.id)); list.sort((a, b) => b.n - a.n).forEach((c, i) => { const id = have.find((h) => metres(h, c) < r * 0.4)?.id ?? cs.run(p.id, c.lat, c.lng, r, of(c)).lastInsertRowid; for (const t of terms) { if (t.p > maxP || (t.sea && !sea)) continue; kw.run(t.c, t.t, t.l, t.p); 
            jobs += ij.run(id, kid.get(t.t).id, orderOf(t.p, i, rank, first.length)).changes; } }); } });
    for (const t of [...cfg.near, ...cfg.wide]) db.prepare("update jobs set priority = priority % 1000000 + ? where status = 'pending' and priority < 4000000 and keyword_id = (select id from keywords where term = ?) and cell_id in (select id from cells where region_id = ?)").run(t.p * 1e6, t.t, p.id);
    out[p.id] = { near: C.near.length, wide: C.wide.length, jobs, open: open.length }; }
  log(`plan: ${Object.keys(out).length} provinces, ${Object.values(out).reduce((s, x) => s + x.jobs, 0)} searches`); return out;
}

// A search near a border returns the neighbour's places too: each belongs to the province it stands in, not
// the one that was being searched. What the
// Algiers sweep caught beyond its border and set aside goes to the neighbour too. Run before validate.
export function assign(db, { log = console.log } = {}) {
  const P = provinces(); const up = db.prepare('update places set region_id = ? where place_id = ?'); let moved = 0;
  tx(db, () => { for (const p of db.prepare("select place_id, lat, lng, region_id from places where lat is not null and (region_id <> 'algiers' or coord_flag = 'outside_region')").all()) { const own = P.find((r) => r.id === p.region_id); if (own && inGeometry(p, own.geometry)) continue; const to = P.find((r) => r.id !== 'algiers' && inBox(p, r.box) && inGeometry(p, r.geometry)); if (to) { up.run(to.id, p.place_id); moved += 1; } } });
  log(`assign: ${moved} places moved to the province they stand in`); return { moved };
}

// Do Google's listing and an open record describe one place? Both must be of a known, matching kind; past 60 m the names
// must be nearly the same, since a shared word ("King", "Brachma", the town) is then a neighbour, not a match.
const ALIKE = [['culture', 'outdoor'], ['food', 'nightlife'], ['entertainment', 'outdoor'], ['entertainment', 'sport_wellness'], ['culture', 'entertainment']];
export function sameplace(p, kind, o, d) {
  const k = kindOf(o.category, o.name)?.kind; if (!kind || !k || (k !== kind && !ALIKE.some(([a, b]) => (a === k && b === kind) || (b === k && a === kind)))) return false;
  if (namesAgree(p.name, o.name) !== true || !kindsAgree(kind, o.category, o.name)) return false;
  const a = distinct(p.name), b = distinct(o.name); const small = a.size <= b.size ? a : b, big = small === a ? b : a; const whole = small.size > 0 && [...small].every((t) => big.has(t));
  return d <= 60 ? whole || (small.size > 0 && nameSimilarity(p.name, o.name) >= 0.9) : whole && nameSimilarity(p.name, o.name) >= 0.85;
}
const QUICK = /universitaire|tacos|burger|pizz|snack|sandwich|chawarma|shawarma|chaouarma|fast.?food|بيتزا|شاورما|برغر/i; // a quick bite, whatever Google files it under

// How sure we are, and of what. A: Google and an open record agree on name, kind and place. A2: the same, with the business's own site.
// lead: Google alone (kept, never published by itself). near: something close with a like name; a person decides.
export function confirm(db, { log = console.log } = {}) {
  const words = db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]); addPlaceWords(db.prepare('select name from communes').all().map((r) => r.name)); setPlaceWords(words);
  db.exec('create table if not exists national (place_id text primary key, region_id text, kind text, type text, ordinary integer, level text, open_source text, open_ref text, distance_m real, both integer, website integer, worth real, checked_at text)');
  const P = db.prepare("select place_id, region_id, name, category, lat, lng, phone_key, website, website_kind, hours, rating, review_count, coord_flag, status from places where region_id <> 'algiers'").all(); const ver = new Map(db.prepare("select place_id, verdict, venue_id from matches").all().map((m) => [m.place_id, m])); const dup = new Set(db.prepare('select b from internal_dupes').all().map((x) => x.b));
  const O = db.prepare("select id ref, name, category, lat, lng, phones, websites, region_id from overture_places where region_id <> 'algiers'").all().map((o) => ({ ...o, source: 'overture', keys: JSON.parse(o.phones ?? '[]').map(phoneKey).filter(Boolean) })); const S = db.prepare("select osm_id ref, name, category, lat, lng, tags, region_id from osm_places where region_id <> 'algiers'").all().map((o) => ({ ...o, source: 'osm', keys: [phoneKey(JSON.parse(o.tags ?? '{}').phone)].filter(Boolean) }));
  const iO = new GeoIndex(O); const iS = new GeoIndex(S); const phone = new Map(); for (const o of [...O, ...S]) for (const k of o.keys) (phone.get(k) ?? phone.set(k, []).get(k)).push(o);
  const hotels = []; const n = {}; const bump = (k) => { n[k] = (n[k] ?? 0) + 1; }; const taken = new Map();
  tx(db, () => { db.exec('delete from national'); const ins = db.prepare("insert into national values (?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))"); const il = db.prepare('insert or replace into links(place_id, source, ref, score, distance_m) values (?,?,?,?,?)');
    for (const p of P.sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))) { const t = kindOf(p.category, p.name); const v = ver.get(p.place_id); let level; let best = null; let both = 0;
      const find = (idx) => idx.near(p, 200).map(([o, d]) => ({ o, d })).filter((x) => sameplace(p, t?.kind, x.o, x.d)).sort((a, b) => a.d - b.d)[0] ?? null;
      if (!LOCATED.has(p.coord_flag)) level = 'unlocated'; else if (v?.verdict === 'duplicate') level = 'ours'; else if (dup.has(p.place_id)) level = 'twice'; else if (!t || !isDestination(t.kind, t.type, p.name)) level = 'not_outing'; else if (/clos|ferm/i.test(p.status ?? '') && /perman|définitiv/i.test(p.status ?? '')) level = 'closed'; else {
        const a = find(iO); const b = find(iS); both = a && b ? 1 : 0; best = b ?? a; if (!best && p.phone_key) { const o = (phone.get(p.phone_key) ?? []).find((x) => metres(p, x) < 400 && sameplace(p, t.kind, x, 0)); if (o) best = { o, d: metres(p, o) }; }
        const key = best && `${best.o.source}:${best.o.ref}`; if (key && taken.has(key)) { level = 'twice'; best = null; } else if (best) { taken.set(key, p.place_id); level = v?.verdict === 'possible' ? 'near' : 'A'; il.run(p.place_id, best.o.source, best.o.ref, 1, best.d); } else level = v?.verdict === 'possible' ? 'near' : 'lead'; }
      const site = p.website_kind === 'website' || p.website_kind === 'site' ? 1 : 0; const votes = Number(p.review_count) || 0; const ordinary = t && (ORDINARY.has(t.type) || (t.kind === 'food' && QUICK.test(p.name))) ? 1 : 0;
      // What to look into first. Used here only: Google's ratings are never shown or published.
      const worth = (t ? { culture: 1.2, nightlife: 1.3, outdoor: 1.1, entertainment: 1.1, stay: 0.8, food: 0.9, sport_wellness: 0.6 }[t.kind] ?? 0.5 : 0) * (1 + Math.log10(1 + votes)) * (p.rating ? 0.4 + Math.max(0, p.rating - 3) * 0.6 : 0.4) * (ordinary ? 0.45 : 1) * (site ? 1.15 : 1);
      if (level === 'A' && t.kind === 'stay') hotels.push(p);
      ins.run(p.place_id, p.region_id, t?.kind ?? null, t?.type ?? null, ordinary, level, best?.o.source ?? null, best?.o.ref ?? null, best?.d ?? null, both, site, Math.round(worth * 100) / 100); bump(level); }
    // Two hotels on one spot: usually one name replaced the other, and old records keep both. A person says which is there now.
    const hi = new GeoIndex(hotels); const ask = db.prepare("update national set level = 'near' where place_id = ?"); for (const p of hotels) if (hi.near(p, 40).some(([q]) => q !== p)) { ask.run(p.place_id); n.A -= 1; bump('near'); } });
  log(`confirm: ${JSON.stringify(n)}`); return n;
}

export function coverage(db, { log = console.log } = {}) {
  const q = (s, ...a) => db.prepare(s).all(...a); const R = {}; const at = (r) => (R[r] ??= { google: 0, overture: 0, osm: 0, searches: 0, waiting: 0, failed: 0, levels: {}, kinds: {}, ours: 0 }); const box = provinces();
  for (const x of q('select region_id r, count(*) n from places group by 1')) at(x.r).google = x.n; for (const x of q('select region_id r, count(*) n from overture_places group by 1')) at(x.r).overture = x.n; for (const x of q('select region_id r, count(*) n from osm_places group by 1')) at(x.r).osm = x.n;
  for (const x of q("select c.region_id r, j.status s, count(*) n from jobs j join cells c on c.id = j.cell_id where j.error is not 'parked' group by 1, 2")) at(x.r)[x.s === 'done' ? 'searches' : x.s === 'failed' ? 'failed' : 'waiting'] += x.n;
  if (db.prepare("select 1 from sqlite_master where name = 'national'").get()) for (const x of q('select region_id r, level l, kind k, ordinary o, count(*) n from national group by 1, 2, 3, 4')) { const a = at(x.r); a.levels[x.l] = (a.levels[x.l] ?? 0) + x.n; if (x.l === 'A' || x.l === 'lead') { const k = (a.kinds[x.k] ??= { A: 0, lead: 0 }); k[x.l] += x.n; } }
  for (const v of q('select lat, lng from catalog where lat is not null')) { const p = box.find((b) => inBox(v, b.box) && inGeometry(v, b.geometry)); if (p) at(p.id).ours += 1; } fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, 'coverage.json'), JSON.stringify({ at: new Date().toISOString(), provinces: R }, null, 1));
  const L = Object.entries(R).sort((a, b) => b[1].google - a[1].google); console.table(Object.fromEntries(L.slice(0, 20).map(([k, x]) => [k, { purday: x.ours, google: x.google, overture: x.overture, osm: x.osm, searches: x.searches, waiting: x.waiting, failed: x.failed, confirmed: x.levels.A ?? 0, leads: x.levels.lead ?? 0 }]))); log(`coverage: ${L.length} provinces, ${L.filter(([, x]) => x.searches).length} searched`); return R;
}

// The label a place carries: the city when it stands in it (12 km), otherwise its own commune. The app itself goes by position.
export const cityList = () => { const N = { oran: 'Oran', constantine: 'Constantine', bejaia: 'Béjaïa', tizi_ouzou: 'Tizi Ouzou', tipaza: 'Tipaza', boumerdes: 'Boumerdès', setif: 'Sétif', annaba: 'Annaba', tlemcen: 'Tlemcen', ghardaia: 'Ghardaïa' }; const src = fs.readFileSync(path.join(ROOT, '..', '..', 'lib', 'places', 'cities.js'), 'utf8'); return [...src.matchAll(/key: '(\w+)', lat: ([\d.-]+), lng: ([\d.-]+), km/g)].filter((m) => N[m[1]]).map((m) => ({ name: N[m[1]], lat: +m[2], lng: +m[3], reach: 12000 })); };

// What is ready for a person to look at: level A only, named and placed from the open record, best first and with
// every kind represented. Writes data/national/review/<province>.{json,md} and one insert-only SQL file. Runs nothing.
// An expired address is often bought and filled with betting or worse, while maps go on listing it.
export const HIJACKED = /\b(daftar|slot ?gacor|slot online|togel|judi|situs|casino|gambling|betting|1xbet|sbobet|poker|jackpot|viagra|porn|escort|domain (is )?for sale|buy this domain|hugedomains)\b/i;
const NEVER = /(^|[/.])hotelcirta\.com/i; // taken over by a gambling site; open data still lists it (seen 31 Dec 2026)
const LIC = { overture: 'CDLA-Permissive-2.0', osm: 'ODbL-1.0' }; const SOCIAL = /facebook\.com|instagram\.com|tiktok\.com|twitter\.com|x\.com\/|linktr\.ee|wa\.me|whatsapp/i;
export function propose(db, { perKind = 25, cities = null, log = console.log } = {}) {
  const out = path.join(DIR, 'review'); fs.mkdirSync(out, { recursive: true }); const parse = (t, d) => { try { return JSON.parse(t) ?? d; } catch { return d; } };
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const R = db.prepare("select n.*, p.name gname, p.commune, p.phone_key, g.name province from national n join places p on p.place_id = n.place_id join regions g on g.id = n.region_id where n.level = 'A' order by n.worth desc").all();
  const ov = db.prepare('select name, category, lat, lng, phones, websites, socials, confidence, retrieved_at from overture_places where id = ?'); const os = db.prepare('select name, category, lat, lng, tags, retrieved_at from osm_places where osm_id = ?'); const read = new Map(db.prepare('select place_id, status, title, description from enrichment order by fetched_at').all().map((e) => [e.place_id, e])); const by = {}; const skip = {}; const no = (w) => { skip[w] = (skip[w] ?? 0) + 1; };
  for (const r of R) {
    const osm = r.open_source === 'osm'; const o = (osm ? os : ov).get(r.open_ref); if (!o) { no('record gone'); continue; } const cat = catalogueCategory(r.kind, r.type); if (!cat) { no('kind not shown in Purday'); continue; }
    if (r.ordinary) { no('ordinary'); continue; } if (!distinct(o.name).size) { no('name says nothing'); continue; }
    const L = (by[r.region_id] ??= []); if (L.filter((x) => x.raw_category === cat).length >= perKind) { no('enough of its kind'); continue; }
    const tags = osm ? parse(o.tags, {}) : {}; const phone = phoneKey(osm ? tags.phone ?? tags['contact:phone'] ?? '' : parse(o.phones, [])[0] ?? '') ?? null; const site = (osm ? [tags.website ?? tags['contact:website']] : parse(o.websites, [])).find((u) => u && !SOCIAL.test(u) && !NEVER.test(u)) ?? null; const insta = (osm ? [tags['contact:instagram']] : parse(o.socials, [])).find((u) => /instagram\.com\//i.test(u ?? '')) ?? null;
    const seen = read.get(r.place_id); const good = seen?.status === 'ok' && !HIJACKED.test(`${seen.title ?? ''} ${seen.description ?? ''}`) ? site : null; if (site && !good) no(seen?.status === 'ok' ? 'website hijacked (place kept, link dropped)' : 'website not read yet (place kept, link dropped)'); const at = o.retrieved_at; const A = (field, more = '') => ({ field, source: r.open_source, ref: r.open_ref + more, licence: LIC[r.open_source], at });
    const city = cities?.find((c) => metres(c, o) <= c.reach)?.name ?? r.commune ?? r.province;
    L.push({ gid: r.place_id, name: o.name.trim(), raw_category: cat, kind: r.kind, type: r.type, lat: +o.lat.toFixed(7), lng: +o.lng.toFixed(7), city, address: r.commune ?? null, phone, website: good, instagram: insta, opening_hours: tags.opening_hours ?? null, confidence: r.both ? 'three sources' : 'two sources', distance_m: Math.round(r.distance_m), worth: r.worth,
      unknown: ['price', 'photo', 'atmosphere', ...(tags.opening_hours ? [] : ['hours']), ...(phone ? [] : ['phone']), ...(good ? [] : ['website'])], attributions: [A('name'), A('position'), A('category', ` (${o.category ?? 'uncategorised'}; mapped by Purday)`), ...(phone ? [A('phone')] : []), ...(good ? [A('website')] : [])] });
  }
  const all = Object.values(by).flat(); for (const [k, L] of Object.entries(by)) { fs.writeFileSync(path.join(out, `${k}.json`), JSON.stringify(L, null, 1)); fs.writeFileSync(path.join(out, `${k}.md`), `# ${k}: ${L.length} places confirmed by two or more sources\n\n| Place | Kind | City | Sources | Apart | Still unknown |\n|---|---|---|---|---|---|\n${L.map((x) => `| ${x.name.replace(/\|/g, '/')} | ${x.type} | ${x.city} | ${x.confidence} | ${x.distance_m} m | ${x.unknown.join(', ')} |`).join('\n')}\n`); }
  const stamp = `discovery-national-${new Date().toISOString().slice(0, 10)}`; if (all.length) fs.writeFileSync(path.join(out, 'publish.sql'), `-- ${all.length} places. NOT applied: needs the owner's approval. Insert-only; undo with the batch id ${stamp}.\n${batchSql(all, stamp)}\n`);
  log(`propose: ${all.length} ready for review in ${Object.keys(by).length} provinces; left out ${JSON.stringify(skip)}`); return { ready: all.length, by: Object.fromEntries(Object.entries(by).map(([k, L]) => [k, L.length])), skip };
}

// One bounded round of everything, safe to stop and to run again: old searches come back, new ones run, what was found is
// placed, checked and matched, one more province gets its OpenStreetMap places, the most promising websites are read
// (robots.txt respected), and the review lists are written afresh. Nothing is published. One round at a time.
export async function cycle(db, steps, { sites = 60, log = console.log } = {}) {
  fs.mkdirSync(DIR, { recursive: true }); const lock = path.join(DIR, 'cycle.lock'); const other = fs.existsSync(lock) ? Number(fs.readFileSync(lock, 'utf8')) : 0; let alive = false; if (other && other !== process.pid) try { process.kill(other, 0); alive = true; } catch { /* that run ended without tidying up */ }
  if (alive) { log(`cycle: another round is running (${other}); nothing done`); return null; } fs.writeFileSync(lock, String(process.pid)); const failed = [];
  // One step failing (a site down, a busy server) must not cost the round the others.
  const step = async (name, f) => { try { return await f(); } catch (e) { failed.push(name); log(`cycle: ${name} failed (${e.message}); going on`); return null; } };
  try {
    await step('refresh', () => refresh(db, { log })); await step('discover', steps.discover); await step('assign', () => assign(db, { log })); await step('validate', steps.validate); await step('catalog', steps.catalog); await step('match', steps.match);
    const next = db.prepare("select r.id from regions r where r.id <> 'algiers' and not exists (select 1 from osm_places o where o.region_id = r.id) order by (select count(*) from places p where p.region_id = r.id) desc limit 1").get(); if (next) await step(`osm ${next.id}`, () => steps.osm(next.id));
    await step('confirm', () => confirm(db, { log })); await step('websites', () => steps.enrich(siteRows(db, sites))); await step('coverage', () => coverage(db, { log })); if (steps.scoreboard) await step('scoreboard', steps.scoreboard); const r = await step('propose', () => propose(db, { cities: cityList(), log })); log(`cycle: done${failed.length ? `, failed steps: ${failed.join(', ')}` : ''}`); return { ready: r?.ready ?? 0, failed };
  } finally { fs.rmSync(lock, { force: true }); }
}
// The websites worth reading next: confirmed places first, then leads, the most promising of each; never one already read.
export const siteRows = (db, limit = 60) => db.prepare("select p.place_id, p.name, p.category, p.website, p.website_kind from national n join places p on p.place_id = n.place_id where n.level in ('A', 'lead') and n.website = 1 and not exists (select 1 from enrichment e where e.place_id = p.place_id and e.url = p.website) order by n.level = 'A' desc, n.worth desc limit ?").all(Number(limit));

// Searches older than `days` go back in the queue, the most changeable kinds first; failed ones too. Nothing is searched twice by accident.
export function refresh(db, { days = 60, limit = 500, log = console.log } = {}) { const n = db.prepare("update jobs set status = 'pending', attempts = 0, error = null where id in (select j.id from jobs j join cells c on c.id = j.cell_id where c.region_id <> 'algiers' and (j.status = 'failed' or (j.status = 'done' and c.level = 0 and j.finished_at < datetime('now', ?))) order by j.status desc, j.finished_at limit ?)").run(`-${Number(days)} days`, Number(limit)).changes; log(`refresh: ${n} searches queued again`); return n; }
