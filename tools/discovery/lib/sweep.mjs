// Algiers sweep 2: what the first grid (78 everyday terms, 2.5 km) did not ask Google for.
//   - activities, experiences, food styles, stays, nightlife, hidden gems and tours, in French,
//     Arabic and English including Algerian expressions, on a coarse 7 km grid (niche terms
//     return far fewer than the 60-result split threshold; dense ones split automatically);
//   - multi-venue complexes: hotels, malls, sports and leisure complexes, beaches and dense
//     clusters get a 350 m cell searched for the tenants inside (restaurant, café, lounge, club,
//     spa ...), and every place found within 150 m is linked to its parent in place_parents;
//   - coverage: per commune and per category, with saturation (share of new places in the last
//     searches) and generated gap searches for thin commune x category pairs.
// Uses the existing jobs/cells/keywords tables, so `node run.mjs discover` runs it, resumably.
import { tx } from './db.mjs';
import { hexCircles, metres, inGeometry } from './geo.mjs';

// [group, priority (1 first), terms]
export const SWEEP_TERMS = [
  ['sweep:activity', 1, ['activités loisirs', 'piscine', 'piscine couverte', 'centre équestre équitation', 'paintball', 'laser game', 'trampoline park', 'salle de jeux vidéo', 'billard', 'padel', 'tennis club', 'city foot terrain', 'escalade', 'location jet ski', 'balade en bateau', 'excursion', 'visite guidée', 'atelier poterie', 'atelier peinture', 'cours de cuisine', 'école de danse', 'salle de spectacle', 'salle de concert', 'parc pour enfants', 'espace de jeux enfants', 'réalité virtuelle', 'patinoire', 'minigolf', 'centre de loisirs', 'kayak', 'surf', 'plage aménagée', 'ألعاب أطفال', 'مسبح', 'فروسية', 'حديقة تسلية', 'قاعة ألعاب', 'things to do', 'kids activities']],
  ['sweep:hidden', 1, ['belvédère', 'vue sur mer', 'corniche', 'promenade', 'sentier', 'square', 'fontaine', 'palais', 'site archéologique', 'fort ottoman', 'phare', 'espace culturel', 'galerie', 'street art', 'marché aux puces', 'souk', 'marché couvert', 'marché aux poissons', 'artisan', 'lieu historique', 'نقطة مشاهدة', 'حديقة', 'قصر', 'سوق', 'viewpoint', 'hidden gem']],
  ['sweep:food', 2, ['restaurant libanais', 'restaurant turc', 'restaurant syrien', 'restaurant italien', 'sushi', 'restaurant asiatique', 'restaurant indien', 'restaurant mexicain', 'burger', 'shawarma', 'crêperie', 'brunch', 'rooftop', 'restaurant panoramique', 'restaurant gastronomique', 'couscous', 'karantika garantita', 'chorba', 'dessert', 'gaufre', 'chocolaterie', 'coffee shop', 'torréfaction café', 'snack', 'sandwicherie', 'steakhouse', 'fruits de mer', 'restaurant familial', 'مطعم شعبي', 'حلويات', 'مقهى شعبي', 'بيتزا', 'best restaurant', 'street food']],
  ['sweep:stay', 2, ['hôtel 5 étoiles', 'hôtel boutique', 'résidence hôtelière', 'appart hôtel', 'villa location vacances', 'hostel', 'complexe touristique', 'hôtel avec piscine', 'فندق فخم', 'resort']],
  ['sweep:night', 2, ['club', 'bar', 'cabaret', 'piano bar', 'discothèque', 'chicha', 'karaoké', 'nightclub']],
  ['sweep:tours', 3, ['voyages organisés', 'tour operator', 'club de randonnée', 'sorties organisées', 'رحلات سياحية']],
];
export const TENANT_TERMS = ['restaurant', 'café', 'lounge', 'club', 'bar', 'spa', 'salle de sport', 'salle de jeux', 'glacier', 'مطعم', 'مقهى'];
const PARENT_TYPES = new Set(['hotel', 'apart_hotel', 'shopping_mall', 'sports_complex', 'amusement_park', 'beach', 'marina', 'market', 'cultural_centre', 'park']);

export function sweepInit(db, { region = 'algiers', radius = 7000, log = console.log } = {}) {
  const geometry = JSON.parse(db.prepare('select geometry from regions where id = ?').get(region).geometry);
  const centre = { lat: 36.7538, lng: 3.0588 };
  const circles = hexCircles(geometry, radius).sort((a, b) => metres(a, centre) - metres(b, centre));
  const st = { keywords: 0, cells: 0, jobs: 0 };
  tx(db, () => {
    const ik = db.prepare('insert or ignore into keywords(category, term, lang, priority) values (?,?,?,?)');
    const findCell = db.prepare('select id from cells where region_id = ? and level = 0 and radius_m = ? and abs(lat - ?) < 1e-7 and abs(lng - ?) < 1e-7');
    const ic = db.prepare('insert into cells(region_id, lat, lng, radius_m, level) values (?,?,?,?,0)');
    const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority) values (?,?,?)');
    const kid = db.prepare('select id from keywords where term = ?');
    const cellIds = circles.map((c) => findCell.get(region, radius, c.lat, c.lng)?.id ?? (st.cells++, ic.run(region, c.lat, c.lng, radius).lastInsertRowid));
    for (const [group, p, terms] of SWEEP_TERMS) {
      for (const t of terms) {
        st.keywords += ik.run(group, t, /[؀-ۿ]/.test(t) ? 'ar' : /things|kids|best|hidden|viewpoint|nightclub|street food|resort/.test(t) ? 'en' : 'fr', p).changes;
        const k = kid.get(t).id;
        cellIds.forEach((c, rank) => { st.jobs += ij.run(c, k, p * 1e6 + 500000 + rank * 100).changes; });
      }
    }
  });
  log(`sweep-init ${region}: ${circles.length} cells of ${radius} m, ${JSON.stringify(st)}`);
  return st;
}

// Parents: big or multi-tenant places. A hotel, mall, sports complex, beach, market or park with
// 30+ reviews, plus any point where 5+ distinct places sit within 60 m (a building with tenants).
export function findComplexes(db, { region = 'algiers', log = console.log } = {}) {
  db.exec(`create table if not exists complexes (id integer primary key, place_id text unique, name text, type text, lat real, lng real, reason text, cell_id integer, created_at text default (datetime('now')));
    create table if not exists place_parents (place_id text not null, complex_id integer not null, distance_m real, primary key (place_id, complex_id))`);
  const ver = new Map(db.prepare("select subject, place_type from verification where subject like 'place:%'").all().map((r) => [r.subject.slice(6), r.place_type]));
  const P = db.prepare("select place_id, name, lat, lng, review_count from places where region_id = ? and coord_flag in ('ok', 'shared_point')").all(region);
  const cand = new Map();
  for (const p of P) { const t = ver.get(p.place_id); if (PARENT_TYPES.has(t) && (p.review_count ?? 0) >= 30) cand.set(p.place_id, { ...p, type: t, reason: `${t}, ${p.review_count} reviews` }); }
  // dense clusters on a 60 m grid
  const grid = new Map(); const key = (p) => `${Math.round(p.lat / 0.00054)}|${Math.round(p.lng / 0.00067)}`;
  for (const p of P) { const k = key(p); (grid.get(k) ?? grid.set(k, []).get(k)).push(p); }
  for (const g of grid.values()) {
    if (g.length < 5) continue;
    const top = g.slice().sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0))[0];
    if (!cand.has(top.place_id)) cand.set(top.place_id, { ...top, type: ver.get(top.place_id) ?? 'cluster', reason: `${g.length} places within 60 m` });
  }
  // merge parents closer than 250 m (one search cell covers both)
  const list = [...cand.values()].sort((a, b) => (b.review_count ?? 0) - (a.review_count ?? 0)); const kept = [];
  for (const c of list) if (!kept.some((k) => metres(k, c) < 250)) kept.push(c);
  const st = { candidates: cand.size, complexes: kept.length, cells: 0, jobs: 0 };
  tx(db, () => {
    const ins = db.prepare('insert or ignore into complexes(place_id, name, type, lat, lng, reason) values (?,?,?,?,?,?)');
    const ic = db.prepare("insert into cells(region_id, lat, lng, radius_m, level, commune) values (?,?,?,350,3,'complex')");
    const setCell = db.prepare('update complexes set cell_id = ? where place_id = ? and cell_id is null');
    const ik = db.prepare("insert or ignore into keywords(category, term, lang, priority) values ('tenant', ?, ?, 1)");
    const kid = db.prepare('select id from keywords where term = ?');
    const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority) values (?,?,?)');
    for (const t of TENANT_TERMS) ik.run(t, /[؀-ۿ]/.test(t) ? 'ar' : 'fr');
    kept.forEach((c, rank) => {
      ins.run(c.place_id, c.name, c.type, c.lat, c.lng, c.reason);
      const row = db.prepare('select cell_id from complexes where place_id = ?').get(c.place_id);
      let cell = row.cell_id; if (!cell) { cell = ic.run(region, c.lat, c.lng).lastInsertRowid; setCell.run(cell, c.place_id); st.cells++; }
      // tenant terms are already in the keyword table for the first grid ("restaurant", "café"); reuse ids
      for (const t of TENANT_TERMS) st.jobs += ij.run(cell, kid.get(t).id, 1e6 + 200000 + rank * 20).changes;
    });
  });
  log(`complexes ${region}: ${JSON.stringify(st)}`);
  return st;
}

export function linkTenants(db, { log = console.log } = {}) {
  const C = db.prepare('select id, place_id, lat, lng from complexes').all();
  const P = db.prepare("select place_id, lat, lng from places where coord_flag in ('ok', 'shared_point')").all();
  let n = 0;
  tx(db, () => {
    const ins = db.prepare('insert or ignore into place_parents(place_id, complex_id, distance_m) values (?,?,?)');
    for (const c of C) for (const p of P) { if (p.place_id === c.place_id) continue; const d = metres(c, p); if (d <= 150) n += ins.run(p.place_id, c.id, Math.round(d)).changes; }
  });
  const s = db.prepare('select count(distinct complex_id) c, count(distinct place_id) p from place_parents').get();
  log(`tenants: ${n} new links; ${s.p} places linked to ${s.c} complexes`);
  return s;
}

// Coverage: commune x category, saturation of recent searches, gap searches for thin pairs.
export function coverage(db, { region = 'algiers', log = console.log, makeGapJobs = false } = {}) {
  const communes = db.prepare('select name, geometry from communes where region_id = ?').all(region).map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const kinds = new Map(db.prepare("select subject, purday_kind, status from verification where subject like 'place:%'").all().map((r) => [r.subject.slice(6), r]));
  const P = db.prepare("select place_id, lat, lng, commune, first_seen from places where region_id = ? and coord_flag in ('ok', 'shared_point', 'boundary_edge')").all(region);
  const grid = {}; const KINDS = ['food', 'stay', 'culture', 'outdoor', 'entertainment', 'sport_wellness', 'nightlife', 'shopping', 'agency', 'events'];
  for (const c of communes) grid[c.name] = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (const p of P) { const k = kinds.get(p.place_id)?.purday_kind; const c = p.commune && grid[p.commune] ? p.commune : null; if (c && KINDS.includes(k)) grid[c][k]++; }
  const recent = db.prepare("select count(*) jobs, sum(results) results, sum(new_places) fresh from (select results, new_places from jobs where status = 'done' order by finished_at desc limit 300)").get();
  const byGroup = db.prepare("select k.category grp, count(*) jobs, sum(j.results) results, sum(j.new_places) fresh from jobs j join keywords k on k.id = j.keyword_id where j.status = 'done' group by 1 order by 1").all();
  // thin pairs: below a quarter of the median for that kind among communes that have any of it
  const gaps = [];
  for (const k of KINDS) {
    const vals = Object.values(grid).map((r) => r[k]).filter((v) => v > 0).sort((a, b) => a - b); const med = vals[vals.length >> 1] ?? 0;
    for (const [c, r] of Object.entries(grid)) if (r[k] < Math.max(2, med / 4)) gaps.push({ commune: c, kind: k, count: r[k], median: med });
  }
  const res = { communes: communes.length, recentSaturation: recent.results ? +(recent.fresh / recent.results).toFixed(3) : null, recent, byGroup, gaps: gaps.length, grid };
  if (makeGapJobs) {
    const TERM = { food: ['restaurant', 'café'], stay: ['hôtel'], culture: ['musée', 'centre culturel'], outdoor: ['parc', 'plage'], entertainment: ['salle de jeux', 'activités loisirs'], sport_wellness: ['salle de sport', 'piscine'], nightlife: ['lounge'], shopping: ['centre commercial', 'marché'], agency: ['agence de voyage'], events: ['salle de spectacle'] };
    let jobs = 0;
    tx(db, () => {
      const ic = db.prepare("insert into cells(region_id, lat, lng, radius_m, level, commune) values (?,?,?,1500,3,?)");
      const find = db.prepare("select id from cells where region_id = ? and level = 3 and radius_m = 1500 and commune = ?");
      const kid = db.prepare('select id from keywords where term = ?');
      const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority) values (?,?,?)');
      for (const g of gaps) {
        const c = communes.find((x) => x.name === g.commune); const pts = P.filter((p) => p.commune === g.commune);
        const ctr = pts.length ? { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length } : null;
        if (!ctr || !inGeometry(ctr, c.g)) continue;
        const cell = find.get(region, g.commune)?.id ?? ic.run(region, ctr.lat, ctr.lng, g.commune).lastInsertRowid;
        for (const t of TERM[g.kind]) { const k = kid.get(t)?.id; if (k) jobs += ij.run(cell, k, 3e6 + 900000).changes; }
      }
    });
    res.gapJobs = jobs;
  }
  log(`coverage ${region}: ${JSON.stringify({ communes: res.communes, recentSaturation: res.recentSaturation, gaps: res.gaps, gapJobs: res.gapJobs ?? 0 })}`);
  return res;
}
