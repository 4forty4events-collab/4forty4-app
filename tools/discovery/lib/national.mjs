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
import { phoneKey, tokens, addPlaceWords } from './normalize.mjs'; import { typeFromCategory, typeFromName, kindOfType } from './taxonomy.mjs'; import { namesAgree, kindsAgree, isDestination, distinct, setPlaceWords } from './dataset.mjs'; import { catalogueCategory } from './publish.mjs';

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

export function plan(db, { only = null, maxP = 3, log = console.log } = {}) {
  const cfg = config(); const P = provinces().filter((p) => p.id !== 'algiers' && (!only || only.includes(p.id))); const first = cfg.first.map(slug); const adm3 = JSON.parse(fs.readFileSync(path.join(DATA, 'boundaries', 'DZA-ADM3.geojson'), 'utf8')).features.map((f) => ({ name: f.properties.shapeName, g: f.geometry, c: centroidOf(f.geometry) })).filter((x) => x.c); const out = {};
  for (const p of P) { const open = db.prepare('select name, category, lat, lng from overture_places where region_id = ?').all(p.id).map((o) => ({ ...o, k: kindOf(o.category, o.name) })).filter((o) => o.k && OUT.has(o.k.kind)); const C = circles(p.geometry, open); const rank = first.includes(p.id) ? first.indexOf(p.id) : first.length + 1; const sea = open.some((o) => o.k.type === 'beach');
    const communes = adm3.filter((c) => inGeometry(c.c, p.geometry)); const of = (pt) => communes.find((c) => inGeometry(pt, c.g))?.name ?? null; let jobs = 0;
    tx(db, () => { const ic = db.prepare('insert or ignore into communes(region_id, name, geometry, lat, lng) values (?,?,?,?,?)'); if (!db.prepare('select 1 from communes where region_id = ?').get(p.id)) for (const c of communes) ic.run(p.id, c.name, JSON.stringify(c.g), c.c.lat, c.c.lng);
      const kw = db.prepare('insert into keywords(category, term, lang, priority) values (?,?,?,?) on conflict(term) do nothing'); const kid = db.prepare('select id from keywords where term = ?'); const cs = db.prepare('insert into cells(region_id, lat, lng, radius_m, level, commune) values (?,?,?,?,0,?)'); const near = db.prepare('select id, lat, lng from cells where region_id = ? and level = 0 and radius_m = ?'); const ij = db.prepare("insert or ignore into jobs(cell_id, keyword_id, priority, status) values (?,?,?,'pending')");
      for (const [list, r, terms] of [[C.near, 2500, cfg.near], [C.wide, 12000, cfg.wide]]) { const have = near.all(p.id, r).filter((h) => !db.prepare("select 1 from jobs where cell_id = ? and error = 'parked' limit 1").get(h.id)); list.sort((a, b) => b.n - a.n).forEach((c, i) => { const id = have.find((h) => metres(h, c) < r * 0.4)?.id ?? cs.run(p.id, c.lat, c.lng, r, of(c)).lastInsertRowid; for (const t of terms) { if (t.p > maxP || (t.sea && !sea)) continue; kw.run(t.c, t.t, t.l, t.p); // priority: term order, then the province, then the busiest circle
            jobs += ij.run(id, kid.get(t.t).id, t.p * 1e6 + rank * 10000 + Math.min(i, 99) * 100).changes; } }); } });
    out[p.id] = { near: C.near.length, wide: C.wide.length, jobs, open: open.length }; }
  log(`plan: ${Object.keys(out).length} provinces, ${Object.values(out).reduce((s, x) => s + x.jobs, 0)} searches`); return out;
}

// A search near a border returns the neighbour's places too: each belongs to the province it stands in, not
// the one that was being searched. Algiers keeps its own closed set. Run before validate.
export function assign(db, { log = console.log } = {}) {
  const P = provinces(); const up = db.prepare('update places set region_id = ? where place_id = ?'); let moved = 0;
  tx(db, () => { for (const p of db.prepare("select place_id, lat, lng, region_id from places where region_id <> 'algiers' and lat is not null").all()) { const own = P.find((r) => r.id === p.region_id); if (own && inGeometry(p, own.geometry)) continue; const to = P.find((r) => r.id !== 'algiers' && inBox(p, r.box) && inGeometry(p, r.geometry)); if (to) { up.run(to.id, p.place_id); moved += 1; } } });
  log(`assign: ${moved} places moved to the province they stand in`); return { moved };
}

// How sure we are, and of what. A: Google and an open record agree on name, kind and place. A2: the same, with the business's own site.
// lead: Google alone (kept, never published by itself). near: something close with a like name; a person decides.
export function confirm(db, { log = console.log } = {}) {
  const words = db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]); addPlaceWords(db.prepare('select name from communes').all().map((r) => r.name)); setPlaceWords(words);
  db.exec('create table if not exists national (place_id text primary key, region_id text, kind text, type text, ordinary integer, level text, open_source text, open_ref text, distance_m real, both integer, website integer, worth real, checked_at text)');
  const P = db.prepare("select place_id, region_id, name, category, lat, lng, phone_key, website, website_kind, hours, rating, review_count, coord_flag, status from places where region_id <> 'algiers'").all(); const ver = new Map(db.prepare("select place_id, verdict, venue_id from matches").all().map((m) => [m.place_id, m])); const dup = new Set(db.prepare('select b from internal_dupes').all().map((x) => x.b));
  const O = db.prepare("select id ref, name, category, lat, lng, phones, websites, region_id from overture_places where region_id <> 'algiers'").all().map((o) => ({ ...o, source: 'overture', keys: JSON.parse(o.phones ?? '[]').map(phoneKey).filter(Boolean) })); const S = db.prepare("select osm_id ref, name, category, lat, lng, tags, region_id from osm_places where region_id <> 'algiers'").all().map((o) => ({ ...o, source: 'osm', keys: [phoneKey(JSON.parse(o.tags ?? '{}').phone)].filter(Boolean) }));
  const iO = new GeoIndex(O); const iS = new GeoIndex(S); const phone = new Map(); for (const o of [...O, ...S]) for (const k of o.keys) (phone.get(k) ?? phone.set(k, []).get(k)).push(o);
  const n = {}; const bump = (k) => { n[k] = (n[k] ?? 0) + 1; }; const taken = new Map();
  tx(db, () => { db.exec('delete from national'); const ins = db.prepare("insert into national values (?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))"); const il = db.prepare('insert or replace into links(place_id, source, ref, score, distance_m) values (?,?,?,?,?)');
    for (const p of P.sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))) { const t = kindOf(p.category, p.name); const v = ver.get(p.place_id); let level; let best = null; let both = 0;
      const find = (idx) => idx.near(p, 200).map(([o, d]) => ({ o, d, a: namesAgree(p.name, o.name) })).filter((x) => x.a === true && kindsAgree(t?.kind, x.o.category, x.o.name) && (x.d < 120 || distinct(p.name).size)).sort((a, b) => a.d - b.d)[0] ?? null;
      if (!LOCATED.has(p.coord_flag)) level = 'unlocated'; else if (v?.verdict === 'duplicate') level = 'ours'; else if (dup.has(p.place_id)) level = 'twice'; else if (!t || !isDestination(t.kind, t.type, p.name)) level = 'not_outing'; else if (/clos|ferm/i.test(p.status ?? '') && /perman|définitiv/i.test(p.status ?? '')) level = 'closed'; else {
        const a = find(iO); const b = find(iS); both = a && b ? 1 : 0; best = b ?? a; if (!best && p.phone_key) { const o = (phone.get(p.phone_key) ?? []).find((x) => metres(p, x) < 400 && kindsAgree(t.kind, x.category, x.name) && namesAgree(p.name, x.name)); if (o) best = { o, d: metres(p, o) }; }
        const key = best && `${best.o.source}:${best.o.ref}`; if (key && taken.has(key)) { level = 'twice'; best = null; } else if (best) { taken.set(key, p.place_id); level = v?.verdict === 'possible' ? 'near' : 'A'; il.run(p.place_id, best.o.source, best.o.ref, 1, best.d); } else level = v?.verdict === 'possible' ? 'near' : 'lead'; }
      const site = p.website_kind === 'website' || p.website_kind === 'site' ? 1 : 0; const votes = Number(p.review_count) || 0; const ordinary = t && ORDINARY.has(t.type) ? 1 : 0;
      // What to look into first. Used here only: Google's ratings are never shown or published.
      const worth = (t ? { culture: 1.2, nightlife: 1.3, outdoor: 1.1, entertainment: 1.1, stay: 0.8, food: 0.9, sport_wellness: 0.6 }[t.kind] ?? 0.5 : 0) * (1 + Math.log10(1 + votes)) * (p.rating ? 0.4 + Math.max(0, p.rating - 3) * 0.6 : 0.4) * (ordinary ? 0.45 : 1) * (site ? 1.15 : 1);
      ins.run(p.place_id, p.region_id, t?.kind ?? null, t?.type ?? null, ordinary, level, best?.o.source ?? null, best?.o.ref ?? null, best?.d ?? null, both, site, Math.round(worth * 100) / 100); bump(level); } });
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

// Searches older than `days` go back in the queue, the most changeable kinds first; failed ones too. Nothing is searched twice by accident.
export function refresh(db, { days = 60, limit = 500, log = console.log } = {}) { const n = db.prepare("update jobs set status = 'pending', attempts = 0, error = null where id in (select j.id from jobs j join cells c on c.id = j.cell_id where c.region_id <> 'algiers' and (j.status = 'failed' or (j.status = 'done' and c.level = 0 and j.finished_at < datetime('now', ?))) order by j.status desc, j.finished_at limit ?)").run(`-${Number(days)} days`, Number(limit)).changes; log(`refresh: ${n} searches queued again`); return n; }
