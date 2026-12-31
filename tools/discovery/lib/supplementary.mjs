// Supplementary sources: Overture Maps and OpenStreetMap. Used to find places the Google
// grid missed, cross-check coordinates, and pick up websites / social links. Google stays
// the primary discovery source.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA, ROOT, RIGHTS, tx } from './db.mjs';
import { bboxOf, inGeometry, metres } from './geo.mjs';
import { GeoIndex } from './quality.mjs';
import { nameSimilarity, phoneKey, addPlaceWords } from './normalize.mjs';

const OVERTURE_RELEASE = process.env.OVERTURE_RELEASE ?? '2026-12-16.0';

function region(db, id) {
  const r = db.prepare('select geometry from regions where id = ?').get(id);
  if (!r) throw new Error(`region ${id} not initialised (node run.mjs init ${id})`);
  return JSON.parse(r.geometry);
}

// Link supplementary rows to Google discoveries: same name nearby, or same phone.
function linkTo(db, source, rows, log) {
  addPlaceWords(db.prepare('select name from communes').all().map((c) => c.name));
  const places = db.prepare("select place_id, name, lat, lng, phone_key from places where coord_flag in ('ok','shared_point','boundary_edge')").all();
  const idx = new GeoIndex(places); const byPhone = new Map(places.filter((p) => p.phone_key).map((p) => [p.phone_key, p]));
  const ins = db.prepare('insert or replace into links(place_id, source, ref, score, distance_m) values (?,?,?,?,?)');
  let linked = 0; const unlinked = [];
  tx(db, () => {
    db.prepare('delete from links where source = ?').run(source);
    for (const r of rows) {
      if (!r.name) continue;
      let best = null;
      for (const ph of r.phoneKeys ?? []) { const p = byPhone.get(ph); if (p) { best = { p, s: 0.95, d: metres(r, p) }; break; } }
      if (!best) for (const [p, d] of idx.near(r, 120)) { const s = nameSimilarity(r.name, p.name); if ((s >= 0.85 && d < 120) || (s >= 0.75 && d < 40)) { if (!best || s > best.s) best = { p, s, d }; } }
      if (best) { ins.run(best.p.place_id, source, r.ref, best.s, best.d); linked++; } else unlinked.push(r);
    }
  });
  log(`${source}: ${rows.length} named places in region, ${linked} linked to Google discoveries, ${unlinked.length} not found by the grid`);
  return { linked, unlinked: unlinked.length };
}

export async function overture(db, regionId = 'algiers', log = console.log) {
  const geom = region(db, regionId); const b = bboxOf(geom);
  const out = path.join(DATA, 'supplementary', `overture-${regionId}-${OVERTURE_RELEASE}.jsonl`); fs.mkdirSync(path.dirname(out), { recursive: true });
  if (!fs.existsSync(out)) {
    log(`overture: reading release ${OVERTURE_RELEASE} for ${regionId} bbox (remote GeoParquet)...`);
    const r = spawnSync('python', [path.join(ROOT, 'overture.py'), OVERTURE_RELEASE, b.minLat, b.minLng, b.maxLat, b.maxLng, out].map(String), { encoding: 'utf8', timeout: 1800e3 });
    if (r.status !== 0) throw new Error(`overture.py failed: ${(r.stderr || '').slice(-400)}`);
  }
  const rows = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.lat != null && inGeometry(x, geom));
  tx(db, () => {
    db.prepare('delete from overture_places where region_id = ?').run(regionId);
    const ins = db.prepare('insert or replace into overture_places(id, name, category, lat, lng, websites, phones, socials, sources, confidence, region_id, retrieved_at) values (?,?,?,?,?,?,?,?,?,?,?,datetime(\'now\'))');
    for (const x of rows) ins.run(x.id, x.name, x.cat ?? x.basic_category, x.lat, x.lng, JSON.stringify(x.websites ?? []), JSON.stringify(x.phones ?? []), JSON.stringify(x.socials ?? []), JSON.stringify(x.sources ?? []), x.confidence, regionId);
  });
  const licences = {}; for (const x of rows) for (const s of x.sources ?? []) licences[`${s.dataset}:${s.license}`] = (licences[`${s.dataset}:${s.license}`] ?? 0) + 1;
  log(`overture: ${rows.length} places inside ${regionId}; source licences ${JSON.stringify(licences)}`);
  const res = linkTo(db, 'overture', rows.map((x) => ({ ...x, ref: x.id, phoneKeys: (x.phones ?? []).map(phoneKey).filter(Boolean) })), log);
  // websites / socials Overture knows for places the Google listing had none
  const add = db.prepare(`insert into sources(place_id, source, source_ref, retrieved_at, rights, confidence, fields) values (?,?,?,datetime('now'),?,?,?)
    on conflict(place_id, source, source_ref) do update set retrieved_at = excluded.retrieved_at, fields = excluded.fields`);
  let extra = 0;
  tx(db, () => {
    for (const l of db.prepare(`select l.place_id, o.id, o.websites, o.socials, o.phones, o.confidence from links l join overture_places o on o.id = l.ref where l.source = 'overture'`).all()) {
      const f = { websites: JSON.parse(l.websites), socials: JSON.parse(l.socials), phones: JSON.parse(l.phones) };
      const fields = Object.entries(f).filter(([, v]) => v.length).map(([k]) => k);
      add.run(l.place_id, 'overture', l.id, RIGHTS.overture, l.confidence ?? 0.5, JSON.stringify({ fields, ...f }));
      if (f.websites.length || f.socials.length) extra++;
    }
  });
  log(`overture: ${extra} linked places carry a website or social profile in Overture`);
  return { ...res, total: rows.length };
}

// OpenStreetMap through public Overpass, in tiles, with backoff. Public instances are often
// at capacity; failures are logged and the command can simply be run again later.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const OSM_FILTER = (b) => `
  nwr["name"]["amenity"~"^(restaurant|cafe|fast_food|ice_cream|bar|pub|nightclub|cinema|theatre|arts_centre|marketplace|place_of_worship|library|bus_station|ferry_terminal)$"](${b});
  nwr["name"]["tourism"](${b}); nwr["name"]["leisure"~"^(park|garden|beach_resort|marina|sports_centre|water_park|stadium|nature_reserve|amusement_arcade|escape_game|bowling_alley|fitness_centre)$"](${b});
  nwr["name"]["historic"](${b}); nwr["name"]["shop"~"^(mall|department_store|supermarket|gift|books|craft|bakery|pastry)$"](${b}); nwr["name"]["natural"="beach"](${b});
  nwr["name"]["office"="travel_agent"](${b}); nwr["name"]["shop"="travel_agency"](${b});
  nwr["name"]["amenity"~"^(hookah_lounge|community_centre|planetarium|music_venue|food_court|events_venue|studio|internet_cafe)$"](${b});
  nwr["name"]["leisure"~"^(swimming_pool|playground|horse_riding|dance|miniature_golf|ice_rink|pitch|track|sports_hall|golf_course|hackerspace|picnic_site)$"](${b});
  nwr["name"]["shop"~"^(confectionery|chocolate|coffee|tea|ice_cream|art|antiques|music|deli|seafood|frame|photo)$"](${b});
  nwr["name"]["club"](${b}); nwr["name"]["sport"](${b}); nwr["name"]["craft"](${b});`;

export async function osm(db, regionId = 'algiers', log = console.log) {
  const geom = region(db, regionId); const b = bboxOf(geom);
  const dir = path.join(DATA, 'supplementary'); fs.mkdirSync(dir, { recursive: true });
  const tiles = []; const n = 3;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const s = b.minLat + (b.maxLat - b.minLat) * i / n, w = b.minLng + (b.maxLng - b.minLng) * j / n;
    tiles.push([s, w, s + (b.maxLat - b.minLat) / n, w + (b.maxLng - b.minLng) / n]);
  }
  const all = new Map(); let failedTiles = 0;
  for (const [k, t] of tiles.entries()) {
    const file = path.join(dir, `osm-${regionId}-${k}.json`);
    let body = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    for (let attempt = 0; !body && attempt < OVERPASS.length * 2; attempt++) {
      const ep = OVERPASS[attempt % OVERPASS.length];
      try {
        const q = `[out:json][timeout:90];(${OSM_FILTER(t.map((x) => x.toFixed(5)).join(','))});out center tags;`;
        const r = await fetch(ep, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'PurdayDiscovery/0.1 (+https://purday.app)' }, body: `data=${encodeURIComponent(q)}`, signal: AbortSignal.timeout(120e3) });
        const txt = await r.text();
        if (r.ok && txt.startsWith('{')) { body = JSON.parse(txt); if (!body.remark || !/error|timeout|runtime/i.test(body.remark)) fs.writeFileSync(file, txt); else body = null; }
      } catch { /* next endpoint */ }
      if (!body) await new Promise((s) => setTimeout(s, Math.min(60e3, 5e3 * 2 ** attempt)));
    }
    if (!body) { failedTiles++; log(`osm: tile ${k} unavailable (all Overpass instances refused); rerun later`); continue; }
    for (const el of body.elements ?? []) {
      const la = el.lat ?? el.center?.lat; const ln = el.lon ?? el.center?.lon; if (la == null) continue;
      const tg = el.tags ?? {};
      all.set(`${el.type}/${el.id}`, { ref: `${el.type}/${el.id}`, name: tg.name, names: { fr: tg['name:fr'], ar: tg['name:ar'], en: tg['name:en'] }, lat: la, lng: ln, tags: tg,
        category: tg.tourism ?? tg.amenity ?? tg.leisure ?? tg.historic ?? tg.shop ?? tg.natural ?? tg.office ?? (tg.club ? `club_${tg.club}` : null) ?? (tg.sport ? `sport_${tg.sport}` : null) ?? (tg.craft ? `craft_${tg.craft}` : null), phoneKeys: [tg.phone, tg['contact:phone']].map(phoneKey).filter(Boolean) });
    }
    log(`osm: tile ${k + 1}/${tiles.length}: ${body.elements?.length ?? 0} elements`);
  }
  const rows = [...all.values()].filter((x) => inGeometry(x, geom));
  tx(db, () => {
    db.prepare('delete from osm_places where region_id = ?').run(regionId);
    const ins = db.prepare("insert or replace into osm_places(osm_id, name, names, category, lat, lng, tags, region_id, retrieved_at) values (?,?,?,?,?,?,?,?,datetime('now'))");
    for (const x of rows) ins.run(x.ref, x.name, JSON.stringify(x.names), x.category, x.lat, x.lng, JSON.stringify(x.tags), regionId);
  });
  log(`osm: ${rows.length} named places inside ${regionId}${failedTiles ? `, ${failedTiles} tile(s) still to fetch` : ''}`);
  return { ...linkTo(db, 'osm', rows, log), failedTiles };
}

// Purday experience-intelligence research (research/experience-intelligence/places/algeria/<city>.json).
// Each record already carries its own sources and confidence. Located records are linked to Google
// discoveries like Overture/OSM rows; unlocated ones and those the grid never found are written to
// data/reports/research-unmatched-<region>.json as leads for gap searches. Nothing is published.
export async function research(db, regionId, file, log = console.log) {
  if (!regionId || !file) throw new Error('usage: node run.mjs research <region> <path to research city json>');
  const geom = region(db, regionId);
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const recs = doc.records ?? [];
  const located = recs.filter((r) => r.location?.lat != null && r.location?.lng != null && ['exact', 'approximate'].includes(r.location.precision) && inGeometry({ lat: r.location.lat, lng: r.location.lng }, geom));
  const rows = located.map((r) => ({ name: r.name, lat: r.location.lat, lng: r.location.lng, ref: r.id, phoneKeys: [] }));
  const res = linkTo(db, 'purday_research', rows, log);
  const linkedRefs = new Set(db.prepare("select ref from links where source = 'purday_research'").all().map((x) => x.ref));
  const unmatched = recs.filter((r) => !linkedRefs.has(r.id)).map((r) => ({ id: r.id, name: r.name, neighbourhood: r.neighbourhood ?? null, category: r.primary_category, confidence: r.verification?.confidence, located: located.includes(r), sources: (r.sources ?? []).map((s) => s.url) }));
  const out = path.join(DATA, 'reports', `research-unmatched-${regionId}.json`); fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ region: regionId, file, records: recs.length, located: located.length, linked: res.linked, unmatched }, null, 1));
  log(`research: ${recs.length} records, ${located.length} located in ${regionId}, ${res.linked} linked; ${unmatched.length} unmatched leads in ${out}`);
  return { records: recs.length, located: located.length, ...res, unmatched: unmatched.length };
}
