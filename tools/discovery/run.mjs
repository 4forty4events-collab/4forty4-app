#!/usr/bin/env node
// Purday destination discovery engine. Local, resumable, no production writes.
//
//   node run.mjs init <region> [--radius 2500] [--park]  boundary, communes, grid, jobs (--park: held)
//   node run.mjs activate <region>                   release a parked region's jobs
//   node run.mjs discover [--minutes 60] [--parallel 2] [--max-priority 3] [--region algiers]
//   node run.mjs validate                            coordinate checks on every place
//   node run.mjs catalog                             read the production catalogue (read-only)
//   node run.mjs match                               duplicates against the catalogue + internal
//   node run.mjs osm <region>                        OpenStreetMap places (supplementary)
//   node run.mjs overture <region>                   Overture Maps places (supplementary)
//   node run.mjs enrich [--limit 200] [--agencies]   official websites: contacts, menus, PDFs, offers
//   node run.mjs report <region>                     coverage report (data/reports)
//   node run.mjs status                              queue and totals
//   node run.mjs resplit [--split-at 60]             split dense searches already done
//   node run.mjs auto [--minutes 120]                discover -> validate -> match -> enrich -> report
//
// Stop a running job loop by creating data/STOP.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { openDb, tx, DATA, ROOT, RIGHTS } from './lib/db.mjs';
import { memoryGate, stats as memStats, freeMb } from './lib/resources.mjs';
import { hexCircles, splitCircle, inGeometry, centroidOf, metres } from './lib/geo.mjs';
import { searchPoint, BIN, BATCH } from './lib/gosom.mjs';
import { phoneKey, classifyUrl, addPlaceWords } from './lib/normalize.mjs';
import { validateCoords, GeoIndex, matchOne, verdictOf, internalDupes, PLUS_ONLY, communeFromAddress, LOCATED } from './lib/quality.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = (name, def) => { const i = argv.indexOf(`--${name}`); return i < 0 ? def : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const pos = argv.filter((a, i) => i > 0 && !a.startsWith('--') && !argv[i - 1].startsWith('--'));
const REGIONS = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'regions.json'), 'utf8'));
const LOGDIR = path.join(DATA, 'logs'); fs.mkdirSync(LOGDIR, { recursive: true }); fs.mkdirSync(path.join(DATA, 'tmp'), { recursive: true });
const logFile = path.join(LOGDIR, `${new Date().toISOString().slice(0, 10)}.log`);
const log = (...a) => { const line = `${new Date().toISOString()} ${a.join(' ')}`; console.log(line); fs.appendFileSync(logFile, line + '\n'); };
const db = openDb();
const now = () => new Date().toISOString();

// ---------------------------------------------------------------- init
async function boundaries() {
  const dir = path.join(DATA, 'boundaries'); fs.mkdirSync(dir, { recursive: true });
  const base = 'https://www.geoboundaries.org/api/current/gbOpen/DZA';
  const get = async (level) => {
    const f = path.join(dir, `DZA-${level}.geojson`);
    if (!fs.existsSync(f)) {
      const meta = await (await fetch(`${base}/${level}/`)).json();
      const body = await (await fetch(meta.simplifiedGeometryGeoJSON)).text();
      fs.writeFileSync(f, body);
    }
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  };
  return { adm1: await get('ADM1'), adm3: await get('ADM3') };
}

async function init(regionId) {
  const cfg = REGIONS[regionId]; if (!cfg) throw new Error(`unknown region ${regionId}; known: ${Object.keys(REGIONS)}`);
  const { adm1, adm3 } = await boundaries();
  const f = adm1.features.find((x) => x.properties.shapeName === cfg.adm1);
  if (!f) throw new Error(`no ADM1 named ${cfg.adm1}`);
  const radius = Number(opt('radius', cfg.radius ?? 2500));
  const geometry = f.geometry;
  const communes = adm3.features.filter((c) => { const ct = centroidOf(c.geometry); return ct && inGeometry(ct, geometry); });
  const circles = hexCircles(geometry, radius);
  const centre = cfg.centre;
  circles.sort((a, b) => metres(a, centre) - metres(b, centre));
  const kw = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'keywords.json'), 'utf8'));
  tx(db, () => {
    db.prepare('insert or replace into regions(id, name, geometry) values (?,?,?)').run(regionId, cfg.name, JSON.stringify(geometry));
    const ic = db.prepare('insert or ignore into communes(region_id, name, geometry, lat, lng) values (?,?,?,?,?)');
    for (const c of communes) { const ct = centroidOf(c.geometry); ic.run(regionId, c.properties.shapeName, JSON.stringify(c.geometry), ct.lat, ct.lng); }
    const existing = db.prepare('select count(*) n from cells where region_id = ? and level = 0').get(regionId).n;
    if (!existing) {
      const cs = db.prepare('insert into cells(region_id, lat, lng, radius_m, level, commune) values (?,?,?,?,0,?)');
      for (const c of circles) cs.run(regionId, c.lat, c.lng, radius, communeOf(c, communes));
    }
    const ik = db.prepare('insert into keywords(category, term, lang, priority) values (?,?,?,?) on conflict(term) do update set category = excluded.category, lang = excluded.lang, priority = excluded.priority');
    for (const cat of kw.categories) for (const t of cat.terms) ik.run(cat.id, t.t, t.lang, t.p);
    // one job per (level-0 cell, keyword); order: keyword priority, then distance from the centre
    const cells = db.prepare('select id from cells where region_id = ? and level = 0 order by id').all(regionId);
    const kws = db.prepare('select id, priority from keywords').all();
    // --park: prepare the queue without letting a running `discover` pick it up (status 'parked');
    // `node run.mjs activate <region>` releases it.
    const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority, status, error) values (?,?,?,?,?)');
    const park = !!opt('park', false);
    cells.forEach((c, rank) => { for (const k of kws) ij.run(c.id, k.id, k.priority * 1e6 + rank * 100, park ? 'skipped' : 'pending', park ? 'parked' : null); });
  });
  const st = db.prepare('select (select count(*) from cells where region_id = ?) cells, (select count(*) from communes where region_id = ?) communes, (select count(*) from keywords) keywords, (select count(*) from jobs j join cells c on c.id = j.cell_id where c.region_id = ?) jobs').get(regionId, regionId, regionId);
  log(`init ${regionId}: radius ${radius} m, ${st.cells} cells, ${st.communes} communes, ${st.keywords} keywords, ${st.jobs} jobs`);
}

function communeOf(p, communes) {
  for (const c of communes) if (inGeometry(p, c.geometry ?? JSON.parse(c.geometry))) return c.properties?.shapeName ?? c.name;
  let best = null, bd = Infinity;
  for (const c of communes) { const ct = c.properties ? centroidOf(c.geometry) : { lat: c.lat, lng: c.lng }; const d = metres(p, ct); if (d < bd) { bd = d; best = c.properties?.shapeName ?? c.name; } }
  return best;
}

// ---------------------------------------------------------------- discover
const upsertPlace = () => db.prepare(`insert into places(place_id, cid, data_id, name, category, categories, address, complete_address, lat, lng, plus_code, phone, phone_key,
  website, website_kind, hours, rating, review_count, price_range, description, thumbnail, status, link, region_id, first_job, raw)
  values (:place_id,:cid,:data_id,:name,:category,:categories,:address,:complete_address,:lat,:lng,:plus_code,:phone,:phone_key,:website,:website_kind,:hours,:rating,:review_count,:price_range,:description,:thumbnail,:status,:link,:region_id,:job,:raw)
  on conflict(place_id) do update set last_seen = datetime('now'), seen_count = seen_count + 1,
    name = coalesce(nullif(excluded.name,''), name), phone = coalesce(nullif(excluded.phone,''), phone), phone_key = coalesce(excluded.phone_key, phone_key),
    website = coalesce(nullif(excluded.website,''), website), website_kind = coalesce(excluded.website_kind, website_kind),
    hours = case when excluded.hours not in ('{}','null') then excluded.hours else hours end,
    rating = coalesce(excluded.rating, rating), review_count = max(coalesce(excluded.review_count,0), coalesce(review_count,0)),
    description = coalesce(nullif(excluded.description,''), description), raw = excluded.raw`);

function storeResults(job, records, regionId) {
  const up = upsertPlace();
  const hit = db.prepare('insert or ignore into place_hits(place_id, job_id, rank) values (?,?,?)');
  const src = db.prepare(`insert into sources(place_id, source, source_ref, retrieved_at, rights, confidence, fields) values (?,?,?,?,?,?,?)
    on conflict(place_id, source, source_ref) do update set retrieved_at = excluded.retrieved_at, fields = excluded.fields`);
  const exists = db.prepare('select 1 from places where place_id = ?');
  let fresh = 0;
  tx(db, () => {
    records.forEach((r, i) => {
      if (!r.place_id) return;
      if (!exists.get(r.place_id)) fresh++;
      const web = r.web_site || null;
      up.run({ place_id: r.place_id, cid: r.cid ?? null, data_id: r.data_id ?? null, name: r.title ?? null, category: r.category ?? null,
        categories: JSON.stringify(r.categories ?? []), address: r.address ?? null, complete_address: JSON.stringify(r.complete_address ?? {}),
        lat: r.latitude ?? null, lng: r.longtitude ?? r.longitude ?? null, plus_code: r.plus_code ?? null, phone: r.phone || null, phone_key: phoneKey(r.phone),
        website: web, website_kind: web ? classifyUrl(web).kind : null, hours: JSON.stringify(r.open_hours ?? {}), rating: r.review_rating || null,
        review_count: r.review_count ?? null, price_range: r.price_range || null, description: r.description || null, thumbnail: r.thumbnail || null,
        status: r.status || null, link: r.link ?? null, region_id: regionId, job: job.id, raw: JSON.stringify(r) });
      hit.run(r.place_id, job.id, i);
      const fields = Object.entries({ name: r.title, category: r.category, address: r.address, coords: r.latitude, phone: r.phone, website: r.web_site, hours: Object.keys(r.open_hours ?? {}).length, rating: r.review_rating }).filter(([, v]) => v).map(([k]) => k);
      src.run(r.place_id, 'google_maps', r.place_id, now(), RIGHTS.google_maps, 0.8, JSON.stringify(fields));
    });
  });
  return fresh;
}

function freeGb(dir) { try { const s = fs.statfsSync(dir); return (s.bavail * s.bsize) / 1e9; } catch { return Infinity; } }

async function discover() {
  const minutes = Number(opt('minutes', 60)); const parallel = Number(opt('parallel', 2)); const maxP = Number(opt('max-priority', 3));
  const region = opt('region', null); const depth = Number(opt('depth', 10)); const maxLevel = Number(opt('max-level', 4));
  // Measured 2026-12-22: a 2.5 km search returning 143 restaurants missed 61% of what four
  // smaller searches found inside the same circle, so Google stops far below 200. Split at 60.
  const splitAt = Number(opt('split-at', 60));
  if (!fs.existsSync(BIN)) throw new Error(`scraper binary not found at ${BIN}`);
  if (!(await import('./lib/collect.mjs')).takeLock()) { log('discover: another collector is running; nothing started'); return; }
  db.prepare("update jobs set status = 'pending' where status = 'running'").run();
  const until = Date.now() + minutes * 60e3; const stopFile = path.join(DATA, 'STOP');
  const claim = db.prepare(`select j.id, j.attempts, j.keyword_id, c.id cell_id, c.lat, c.lng, c.radius_m, c.level, c.region_id, k.term, k.category
    from jobs j join cells c on c.id = j.cell_id join keywords k on k.id = j.keyword_id
    where j.status = 'pending' and j.priority < ? ${region ? 'and c.region_id = ?' : ''} order by j.priority, j.id limit 1`);
  const mark = db.prepare("update jobs set status = 'running', started_at = datetime('now'), attempts = attempts + 1 where id = ?");
  const finish = db.prepare("update jobs set status = ?, results = ?, new_places = ?, capped = ?, error = ?, finished_at = datetime('now'), duration_ms = ? where id = ?");
  let done = 0, failsInRow = 0, newTotal = 0;
  const runId = db.prepare('insert into runs(command) values (?)').run(`discover ${argv.slice(1).join(' ')}`).lastInsertRowid;
  const worker = async (w) => {
    while (Date.now() < until && !fs.existsSync(stopFile)) {
      if (freeGb(DATA) < 5) { log('stop: less than 5 GB free on the data drive'); return; }
      await memoryGate(log, `w${w} `, () => fs.existsSync(stopFile));
      if (fs.existsSync(stopFile)) { log('stop file found'); return; }
      const j = region ? claim.get((maxP + 1) * 1e6, region) : claim.get((maxP + 1) * 1e6);
      if (!j) return;
      mark.run(j.id);
      const r = await searchPoint({ lat: j.lat, lng: j.lng, radiusM: j.radius_m, term: j.term, depth });
      const ok = r.code === 0 && !r.timedOut;
      if (!ok && !r.records.length) {
        failsInRow++;
        const st = j.attempts + 1 >= 3 ? 'failed' : 'pending';
        finish.run(st, 0, 0, 0, (r.errors.join(' | ') || `exit ${r.code}${r.timedOut ? ' timeout' : ''}`).slice(0, 500), r.ms, j.id);
        log(`w${w} job ${j.id} FAIL (${st}) "${j.term}" cell ${j.cell_id}: ${r.errors.join(' | ').slice(0, 200)}`);
        if (failsInRow >= 4) { log('backing off 10 min after 4 failures in a row'); await new Promise((s) => setTimeout(s, 600e3)); failsInRow = 0; }
        continue;
      }
      failsInRow = 0;
      let fresh = null;
      for (let attempt = 0; fresh === null && attempt < 5; attempt++) {
        try { fresh = storeResults(j, r.records, j.region_id); } catch (e) {
          log(`w${w} job ${j.id}: store failed (${e.message}), retrying`); await new Promise((s) => setTimeout(s, 5000 * (attempt + 1)));
        }
      }
      if (fresh === null) { finish.run('pending', 0, 0, 0, 'store failed', r.ms, j.id); continue; }
      // Saturation guard (level 2 and deeper): when under 10% of a full result list is new, the
      // area is already covered by neighbouring searches and splitting again only repeats them.
      const capped = r.records.length >= splitAt ? 1 : 0;
      const saturated = j.level >= 2 && fresh / Math.max(1, r.records.length) < 0.1;
      finish.run('done', r.records.length, fresh, capped, r.errors.length ? r.errors.join(' | ').slice(0, 300) : null, r.ms, j.id);
      if (capped && !saturated && j.level < maxLevel) split(j);
      done++; newTotal += fresh;
      log(`w${w} job ${j.id} "${j.term}" L${j.level} cell ${j.cell_id}: ${r.records.length} results, ${fresh} new${capped ? (saturated ? ', full but saturated (no split)' : j.level >= maxLevel ? ', full at smallest circle (no split)' : ', CAPPED -> split') : ''} (${(r.ms / 1000).toFixed(1)} s)`);
      await new Promise((s) => setTimeout(s, 1500 + Math.random() * 1500)); // polite spacing
    }
  };
  await Promise.all(Array.from({ length: parallel }, (_, i) => worker(i + 1)));
  db.prepare("update runs set finished_at = datetime('now'), stats = ? where id = ?").run(JSON.stringify({ jobs: done, new_places: newTotal, min_free_mb: memStats.minFreeMb, memory_pauses: memStats.pauses, paused_s: Math.round(memStats.pausedMs / 1000) }), runId);
  log(`discover finished: ${done} jobs, ${newTotal} new places; lowest free memory ${memStats.minFreeMb} MB, ${memStats.pauses} memory pause(s)`);
}

// Child cells (reused across keywords: a cell is shared by every keyword that splits there)
// and one child job per child for the keyword that hit the ceiling.
function split(j) {
  tx(db, () => {
    const findChild = db.prepare('select id from cells where parent_id = ? and abs(lat - ?) < 1e-7 and abs(lng - ?) < 1e-7');
    const ic = db.prepare('insert into cells(region_id, lat, lng, radius_m, level, parent_id, commune) values (?,?,?,?,?,?,(select commune from cells where id = ?))');
    const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority) values (?,?,?)');
    const pr = db.prepare('select priority from jobs where id = ?').get(j.id).priority;
    for (const k of splitCircle({ lat: j.lat, lng: j.lng }, j.radius_m)) {
      const id = findChild.get(j.cell_id, k.lat, k.lng)?.id ?? ic.run(j.region_id, k.lat, k.lng, k.r, j.level + 1, j.cell_id, j.cell_id).lastInsertRowid;
      ij.run(id, j.keyword_id, pr + (j.region_id === 'algiers' ? 1 : 4000)); // outside Algiers a closer look waits until every province has had its first
    }
  });
}

// Apply the split rule to searches already done (after changing --split-at).
function resplit() {
  const splitAt = Number(opt('split-at', 60)); const maxLevel = Number(opt('max-level', 4));
  const rows = db.prepare(`select j.id, j.keyword_id, c.id cell_id, c.lat, c.lng, c.radius_m, c.level, c.region_id from jobs j join cells c on c.id = j.cell_id
    where j.status = 'done' and j.results >= ? and c.level < ?
      and not exists (select 1 from cells ch join jobs cj on cj.cell_id = ch.id where ch.parent_id = c.id and cj.keyword_id = j.keyword_id)`).all(splitAt, maxLevel);
  for (const j of rows) { split(j); db.prepare('update jobs set capped = 1 where id = ?').run(j.id); }
  log(`resplit: ${rows.length} searches at or above ${splitAt} results split into ${rows.length * 4} smaller searches`);
}

function activate(regionId) {
  const n = db.prepare(`update jobs set status = 'pending', error = null where status = 'skipped' and error = 'parked' and cell_id in (select id from cells where region_id = ?)`).run(regionId).changes;
  log(`activate ${regionId}: ${n} parked jobs released`);
}

// ---------------------------------------------------------------- validate / catalog / match
function validate() {
  const regionRows = db.prepare('select id, name, geometry from regions').all(); const geoms = new Map(regionRows.map((r) => [r.id, JSON.parse(r.geometry)])); const names = new Map(regionRows.map((r) => [r.id, r.id === 'algiers' ? null : r.name]));
  const centres = new Map();
  for (const h of db.prepare('select h.place_id, c.lat, c.lng from place_hits h join jobs j on j.id = h.job_id join cells c on c.id = j.cell_id').all()) {
    (centres.get(h.place_id) ?? centres.set(h.place_id, []).get(h.place_id)).push({ lat: h.lat, lng: h.lng });
  }
  const shared = new Map(); const sharedPc = new Map();
  for (const r of db.prepare("select printf('%.6f,%.6f', lat, lng) k, address from places where lat is not null").all()) {
    shared.set(r.k, (shared.get(r.k) ?? 0) + 1); if (PLUS_ONLY.test(r.address ?? '')) sharedPc.set(r.k, (sharedPc.get(r.k) ?? 0) + 1);
  }
  const communes = db.prepare('select region_id, name, geometry, lat, lng from communes').all().map((c) => ({ ...c, geometry: JSON.parse(c.geometry) }));
  const up = db.prepare('update places set coord_flag = ?, coord_note = ?, commune = ? where place_id = ?');
  const counts = {};
  tx(db, () => {
    for (const p of db.prepare('select place_id, lat, lng, address, region_id from places').all()) {
      const regionCommunes = communes.filter((c) => c.region_id === p.region_id);
      const v = validateCoords(p, { provinceName: names.get(p.region_id) ?? null, communeNames: regionCommunes.map((c) => c.name), geometry: geoms.get(p.region_id), centres: centres.get(p.place_id) ?? [], sharedCount: p.lat == null ? 0 : shared.get(`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`) ?? 0, sharedPlusOnly: p.lat == null ? 0 : sharedPc.get(`${p.lat.toFixed(6)},${p.lng.toFixed(6)}`) ?? 0 });
      const located = LOCATED.has(v.flag);
      // located: commune from the point. Placeholder / search-centre: only what the address says.
      const commune = located ? communeOf(p, regionCommunes) : communeFromAddress(p.address, regionCommunes.map((c) => c.name));
      up.run(v.flag, located || !commune ? v.note : `${v.note}; commune from address: ${commune}`, commune, p.place_id);
      counts[v.flag] = (counts[v.flag] ?? 0) + 1;
    }
  });
  log(`validate: ${JSON.stringify(counts)}`);
  return counts;
}

async function catalog() {
  const env = Object.fromEntries(fs.readFileSync(path.resolve(ROOT, '..', '..', '.env'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
  const url = env.EXPO_PUBLIC_SUPABASE_URL; const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('EXPO_PUBLIC_SUPABASE_URL / ANON_KEY not in .env');
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url}/rest/v1/venues?select=id,google_place_id,name,category,latitude,longitude,contact_phone,address,source,cover_image_url&order=id&offset=${from}&limit=1000`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`catalogue read ${r.status}`);
    const page = await r.json(); rows.push(...page); if (page.length < 1000) break;
  }
  tx(db, () => {
    db.exec('delete from catalog');
    const ins = db.prepare('insert into catalog(venue_id, google_place_id, name, category, lat, lng, phone_key, address, source, has_cover, synced_at, cover_url) values (?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const v of rows) ins.run(v.id, v.google_place_id, v.name, v.category, v.latitude, v.longitude, phoneKey(v.contact_phone), v.address, v.source, v.cover_image_url ? 1 : 0, now(), v.cover_image_url ?? null);
  });
  log(`catalog: ${rows.length} venues read (read-only, anon key)`);
}

function match() {
  const cat = db.prepare('select venue_id, google_place_id, name, category, lat, lng, phone_key from catalog').all();
  if (!cat.length) throw new Error('catalog is empty: run `node run.mjs catalog` first');
  const index = new GeoIndex(cat.filter((v) => v.lat != null));
  const byGpid = new Map(cat.filter((v) => v.google_place_id).map((v) => [v.google_place_id, v]));
  const byPhone = new Map(); for (const v of cat) if (v.phone_key) (byPhone.get(v.phone_key) ?? byPhone.set(v.phone_key, []).get(v.phone_key)).push(v);
  addPlaceWords(db.prepare('select name from communes').all().map((c) => c.name));
  const places = db.prepare('select place_id, name, category, lat, lng, phone_key, website, coord_flag from places').all();
  const counts = { duplicate: 0, possible: 0, new: 0 };
  tx(db, () => {
    const up = db.prepare("insert or replace into matches(place_id, venue_id, method, score, verdict, distance_m) values (?,?,?,?,?,?)");
    for (const p of places) { const m = matchOne(p, index, byGpid, byPhone); const v = verdictOf(m); counts[v]++; up.run(p.place_id, m?.venue.venue_id ?? null, m?.method ?? null, m?.score ?? null, v, m?.d ?? null); }
    db.exec('delete from internal_dupes');
    const ins = db.prepare('insert or ignore into internal_dupes(a, b, score, method) values (?,?,?,?)');
    for (const d of internalDupes(places)) ins.run(d.a, d.b, d.score, d.method);
  });
  const catSeen = db.prepare("select count(distinct venue_id) n from matches where verdict = 'duplicate'").get().n;
  log(`match: ${JSON.stringify(counts)}; catalogue venues re-found: ${catSeen}/${cat.length}; internal duplicate pairs: ${db.prepare('select count(*) n from internal_dupes').get().n}`);
  return counts;
}

function status() {
  const q = db.prepare(`select c.region_id, k.priority, j.status, count(*) n from jobs j join cells c on c.id = j.cell_id join keywords k on k.id = j.keyword_id group by 1,2,3 order by 1,2,3`).all();
  console.table(q);
  console.log(db.prepare(`select (select count(*) from places) places, (select count(*) from places where coord_flag='ok') located,
    (select count(*) from jobs where capped=1) capped_jobs, (select count(*) from cells) cells, (select count(*) from enrichment) enriched,
    (select count(*) from agency_offers) offers`).get());
}

const STOP = path.join(ROOT, 'data', 'STOP');
async function recorded(fn) {
  const runId = db.prepare('insert into runs(command) values (?)').run(argv.join(' ')).lastInsertRowid;
  const st = await fn();
  db.prepare("update runs set finished_at = datetime('now'), stats = ? where id = ?").run(JSON.stringify(st ?? {}), runId);
  return st;
}
const handlers = {
  init: () => init(pos[0]),
  discover, validate, catalog, match, status, resplit, activate: () => activate(argv[1]),
  osm: async () => (await import('./lib/supplementary.mjs')).osm(db, pos[0], log),
  overture: async () => (await import('./lib/supplementary.mjs')).overture(db, pos[0], log),
  enrich: async () => {
    const runId = db.prepare('insert into runs(command) values (?)').run(`enrich ${argv.slice(1).join(' ')}`).lastInsertRowid;
    const st = await (await import('./lib/enrich.mjs')).enrich(db, { limit: Number(opt('limit', 200)), agencies: !!opt('agencies', false), overture: !!opt('overture', false), parallel: Number(opt('parallel', 1)), stopFile: path.join(ROOT, 'data', 'STOP'), log });
    db.prepare("update runs set finished_at = datetime('now'), stats = ? where id = ?").run(JSON.stringify(st), runId);
    return st;
  },
  // The whole country (lib/national.mjs): seed -> plan -> discover -> validate -> catalog -> match -> confirm -> coverage
  national: () => recorded(async () => { const N = await import('./lib/national.mjs'); const only = opt('only', null); const board = () => JSON.parse(fs.readFileSync(path.join(DATA, 'national', 'scoreboard.json'), 'utf8')); const STEPS = { validate, catalog: async () => { const f = path.join(DATA, 'national', 'catalog.at'); if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 12 * 3600e3) return; await catalog(); fs.writeFileSync(f, now()); }, match, osm: async (id) => (await import('./lib/supplementary.mjs')).osm(db, id, log), scoreboard: async () => (await import('./lib/scoreboard.mjs')).scoreboard(db, { log }), enrich: async (rows) => (await import('./lib/enrich.mjs')).enrich(db, { rows, parallel: 2, log }), balance: async () => { const B = await import('./lib/balance.mjs'); B.rebalance(db, { log }); log(`coverage: ${JSON.stringify(B.writeAssessment(B.assess(db, board())))}`); } }; const f = { seed: () => N.seed(db, { log }), assign: () => N.assign(db, { log }), cycle: async () => N.cycle(db, { discover: async () => (await import('./lib/collect.mjs')).collect(db, { minutes: Number(opt('minutes', 60)), store: storeResults, split, log, freeGb: () => freeGb(DATA) }), ...STEPS }, { sites: Number(opt('sites', 60)), log }), process: async () => N.cycle(db, STEPS, { sites: Number(opt('sites', 0)), log }), deepen: async () => { await N.cycle(db, STEPS, { sites: 0, log }); const B = await import('./lib/balance.mjs'); return B.deepen(db, B.assess(db, board()), { log }); }, plan: () => N.plan(db, { only: typeof only === 'string' ? only.split(',') : null, maxP: Number(opt('max-priority', 3)), log }), confirm: () => N.confirm(db, { log }), coverage: () => N.coverage(db, { log }), scoreboard: async () => (await import('./lib/scoreboard.mjs')).scoreboard(db, { log }), propose: async () => { const C = (await import('./lib/national.mjs')).cityList(); return N.propose(db, { cities: C, perKind: Number(opt('per-kind', 25)), log }); }, refresh: () => N.refresh(db, { days: opt('days', 60), limit: opt('limit', 500), log }) }[pos[0]]; if (!f) throw new Error('national cycle [--minutes n] | seed | plan | assign | confirm | coverage | propose | refresh'); return f(); }),
  collect: () => recorded(async () => (await import('./lib/collect.mjs')).collect(db, { minutes: Number(opt('minutes', 60)), max: Number(opt('batch', 12)), maxP: Number(opt('max-priority', 3)), store: storeResults, split, log, freeGb: () => freeGb(DATA) })),
  report: async () => (await import('./lib/report.mjs')).report(db, pos[0] ?? 'algiers', log),
  // Catalogue intelligence (local only). Each long command is recorded in runs.
  visual: () => recorded(async () => (await import('./lib/visual.mjs')).visualCrawl(db, { limit: Number(opt('limit', 100)), parallel: Number(opt('parallel', 2)), stopFile: STOP, log })),
  vision: () => recorded(async () => (await import('./lib/vision.mjs')).analyse(db, { limit: Number(opt('limit', 500)), ocrAll: !!opt('ocr-all', false), stopFile: STOP, log })),
  docs: () => recorded(async () => (await import('./lib/documents.mjs')).documents(db, { limit: Number(opt('limit', 200)), stopFile: STOP, log })),
  retry: () => recorded(async () => (await import('./lib/enrich.mjs')).retryFailures(db, { parallel: Number(opt('parallel', 2)), stopFile: STOP, log })),
  covers: () => recorded(async () => (await import('./lib/vision.mjs')).catalogueCovers(db, { log, timeoutMs: Number(opt('timeout', 20000)), gapMs: Number(opt('gap', 0)) })),
  audit: () => recorded(async () => (await import('./lib/audit.mjs')).audit(db, { log })),
  relabel: () => recorded(async () => (await import('./lib/vision.mjs')).relabel(db, { stopFile: STOP, log })),
  'retry-images': () => recorded(async () => (await import('./lib/visual.mjs')).retryImages(db, { log })),
  packages: () => recorded(async () => (await import('./lib/packages.mjs')).buildPackages(db, { log })),
  dataset: () => recorded(async () => (await import('./lib/dataset.mjs')).buildDataset(db, { log })),
  readiness: () => recorded(async () => (await import('./lib/dataset.mjs')).readinessReport(db, { log })),
  publish: () => recorded(async () => (await import('./lib/publish.mjs')).publish(db, { apply: !!opt('apply', false), tier: String(opt('tier', 'open')), only: opt('only', null) ? String(opt('only')).split(',') : null, log })),
  'ig-sites': async () => (await import('./lib/instagram.mjs')).crawlCatalogueSites(db, { log, minutes: Number(opt('minutes', 9)) }),
  'ig-discover': async () => (await import('./lib/instagram.mjs')).discoverAccounts(db, { log }),
  'ig-media': async () => (await import('./lib/instagram.mjs')).fetchMedia(db, { log }),
  'ig-report': async () => (await import('./lib/instagram.mjs')).report(db, { log }),
  'enrich': async () => (await import('./lib/venue-enrich.mjs')).runEnrichment(db, { log, minutes: Number(opt('minutes', 9)), refresh: !!opt('refresh', false), redo: !!opt('redo', false), concurrency: Number(opt('concurrency', 3)), only: opt('only', null) ? String(opt('only')).split(',') : null }),
  'enrich-publish': async () => { const m = await import('./lib/venue-enrich.mjs'); const { sql, menus, handles, ids } = m.publishSql(db); const f = path.join(DATA, 'enrich', `publish-${Date.now()}.sql`); fs.writeFileSync(f, sql); log(`enrich-publish: ${menus} menus, ${handles} Instagram handles -> ${f}`); if (opt('apply', false)) { const out = execFileSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['supabase', 'db', 'query', '--linked', '-f', path.relative(path.resolve(DATA, '..', '..', '..'), f).split(path.sep).join('/')], { cwd: path.resolve(DATA, '..', '..', '..'), encoding: 'utf8', shell: process.platform === 'win32' }); log(out.includes('error') ? out : 'applied'); for (const id of ids) db.prepare(`update venue_enrichment set menu_status = 'published', menu_published_at = datetime('now') where venue_id = ?`).run(id); } },
  'first-party': async () => (await import('./lib/firstparty.mjs')).firstParty(db, { log, minutes: Number(opt('minutes', 9)), geocodeBudget: Number(opt('geocodes', 300)) }),
  'open-pair': async () => (await import('./lib/open-pair.mjs')).openPair(db, { log }),
  'commons-search': async () => (await import('./lib/images.mjs')).commonsSearch(db, { log, minutes: Number(opt('minutes', 1e6)) }),
  'commons-search-ids': async () => (await import('./lib/images.mjs')).commonsSearch(db, { log, minutes: Number(opt('minutes', 1e6)), ids: JSON.parse(fs.readFileSync(opt('ids'), 'utf8')) }),
  openverse: async () => (await import('./lib/openverse.mjs')).openverse(db, { log, minutes: Number(opt('minutes', 1e6)) }),
  'tenant-tier': async () => (await import('./lib/tenant-tier.mjs')).tenantTier(db, { log, minutes: Number(opt('minutes', 1e6)) }),
  'website-tier': async () => (await import('./lib/website-tier.mjs')).websiteTier(db, { log, minutes: Number(opt('minutes', 1e6)) }),
  'image-gaps': async () => (await import('./lib/images.mjs')).imageGaps(db, { log, minutes: Number(opt('minutes', 1e6)) }),
  'sweep-init': async () => (await import('./lib/sweep.mjs')).sweepInit(db, { log }),
  complexes: async () => (await import('./lib/sweep.mjs')).findComplexes(db, { log }),
  tenants: async () => (await import('./lib/sweep.mjs')).linkTenants(db, { log }),
  coverage: async () => { const r = (await import('./lib/sweep.mjs')).coverage(db, { log, makeGapJobs: !!opt('gaps', false) }); fs.writeFileSync(path.join(DATA, 'reports', 'coverage-latest.json'), JSON.stringify(r, null, 1)); },
  rekind: () => recorded(async () => (await import('./lib/vision.mjs')).rekind(db, { log })),
  offers: () => recorded(async () => (await import('./lib/vision.mjs')).refreshOffers(db, { log })),
  agencies: () => recorded(async () => (await import('./lib/agencies.mjs')).agencyIntel(db, { log })),
  intel: async () => (await import('./lib/intel-report.mjs')).intelReport(db, log),
  auto: async () => {
    await discover(); validate();
    try { await catalog(); } catch (e) { log(`catalog skipped: ${e.message}`); }
    const sup = await import('./lib/supplementary.mjs'); const reg = opt('region', 'algiers');
    try { await sup.overture(db, reg, log); } catch (e) { log(`overture skipped: ${e.message}`); }
    try { await sup.osm(db, reg, log); } catch (e) { log(`osm skipped: ${e.message}`); }
    try { match(); } catch (e) { log(`match skipped: ${e.message}`); }
    await (await import('./lib/enrich.mjs')).enrich(db, { limit: Number(opt('enrich-limit', 100)), log });
    await (await import('./lib/report.mjs')).report(db, opt('region', 'algiers'), log);
  },
};
if (!handlers[cmd]) { console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 17).join('\n')); process.exit(cmd ? 1 : 0); }
await handlers[cmd]();
