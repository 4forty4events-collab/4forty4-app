// Live evaluation of the Outing Architect on the real catalogue (read-only, anon key).
// Compares the previous selection (priced venues only, priciest first) with the current
// one over repeated reshuffles. Not part of `npm test` (needs the network).
//   node scripts/architect.eval.mjs <cjs-build-dir>   (scripts/_build-cjs.mjs <dir> first)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const build = process.argv[2];
const require = createRequire(path.join(build, 'noop.js'));
const S = require(path.join(build, 'lib/architect/select.js'));
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^EXPO_PUBLIC_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const cols = 'id,name,category,description,latitude,longitude,cover_image_url,image_urls,rating,review_count,price_per_person,price_estimated,hours,menu_status,duration_days';
const CACHE = path.join(build, 'eval-venues.json');
const rows = [];
async function getPage(url, opts) { for (let k = 0; k < 4; k += 1) { try { return await fetch(url, opts); } catch (e) { if (k === 3) throw e; } } }
if (fs.existsSync(CACHE)) rows.push(...JSON.parse(fs.readFileSync(CACHE, 'utf8')));
else for (let from = 0; ; from += 1000) {
  const r = await getPage(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/venues?select=${cols}&is_stub=eq.false&market=eq.DZ&category=neq.travel`, { headers: { apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`, Range: `${from}-${from + 999}` } });
  const page = await r.json(); rows.push(...page); if (page.length < 1000) { fs.writeFileSync(CACHE, JSON.stringify(rows)); break; }
}
const L = rows.filter((v) => v.duration_days == null || v.duration_days === 1).map((v) => {
  const known = v.price_per_person != null && !(v.price_estimated && Number(v.price_per_person) === 0);
  return { kind: 'venue', id: v.id, title: v.name, category: v.category, description: v.description, latitude: v.latitude, longitude: v.longitude,
    imageUrl: v.cover_image_url, imageUrls: v.image_urls ?? [], rating: v.rating, reviewCount: v.review_count, hours: v.hours,
    hasMenu: v.menu_status === 'scraped' || v.menu_status === 'manual', priceKnown: known, plannerCost: known ? Number(v.price_per_person) : null };
});
const hav = (a, b) => { const R = 6371000, r = (d) => (d * Math.PI) / 180; const s = Math.sin(r(b.latitude - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.latitude)) * Math.sin(r(b.longitude - a.lng) / 2) ** 2; return b.latitude == null ? null : 2 * R * Math.asin(Math.sqrt(s)); };

// The previous engine, reproduced: priced venues only, priciest affordable first per slot.
function oldSelect(cands, budget, cats) {
  const pool = cands.filter((c) => c.priceKnown && c.plannerCost <= budget && (!cats || cats.includes(c.category)));
  const order = ['eat', 'do', 'cafe', 'relax', 'extra'];
  const by = new Map(); pool.forEach((c) => { const t = S.dayTypeOf(c.category); if (!by.has(t)) by.set(t, []); by.get(t).push(c); });
  by.forEach((g) => g.sort((a, b) => b.plannerCost - a.plannerCost));
  const picked = []; const cat = {}; let spent = 0;
  for (let pass = 0; pass < 4 && picked.length < 4; pass += 1) for (const t of order) {
    const c = (by.get(t) ?? []).find((x) => !picked.includes(x) && !cat[x.category] && spent + x.plannerCost <= budget);
    if (c && picked.length < 4) { picked.push(c); cat[c.category] = 1; spent += c.plannerCost; }
  }
  return picked;
}

const MARTYRS = { lat: 36.7856, lng: 3.0607 };
const scenarios = [
  { name: 'Plan a day in Algiers (surprise)', vibe: 'surprise', cats: null, budget: 5000, when: 'daytime' },
  { name: 'Nightlife outing tonight', cats: ['nightlife', 'music_event', 'entertainment', 'restaurant', 'cafe'], vibe: 'nightlife', budget: 5000, when: 'tonight' },
  { name: 'Best restaurants (foodie)', vibe: 'foodie', cats: ['restaurant', 'cafe'], budget: 5000, when: 'daytime' },
  { name: 'Cheap for two (1,000 DZD pp)', cats: null, budget: 1000, when: 'daytime' },
  { name: 'Family outing (weekend)', cats: ['outdoor', 'culture', 'entertainment', 'restaurant'], budget: 5000, when: 'weekend' },
  { name: 'Museums and culture', vibe: 'culture', cats: ['culture', 'tourism'], budget: 5000, when: 'daytime' },
  { name: 'Chill: cafes and wellness', vibe: 'chill', cats: ['cafe', 'wellness'], budget: 5000, when: 'daytime' },
  { name: 'Within 3 km of Place des Martyrs', cats: null, budget: 5000, when: 'daytime', near: MARTYRS, radius: 3000 },
];
const ROUNDS = 10;
const report = [];
for (const sc of scenarios) {
  let cands = L.filter((c) => !sc.cats || sc.cats.includes(c.category));
  if (sc.radius) cands = cands.filter((c) => { const d = hav(sc.near, c); return d != null && d <= sc.radius; });
  const oldSeen = new Map(); let oldTotal = 0;
  for (let i = 0; i < ROUNDS; i += 1) oldSelect(cands, sc.budget, sc.cats?.filter((c) => !(sc.vibe === 'nightlife' && (c === 'restaurant' || c === 'cafe')))).forEach((p) => { oldTotal += 1; oldSeen.set(p.id, (oldSeen.get(p.id) ?? 0) + 1); });
  const seen = new Set(); const counts = new Map(); let total = 0, recycled = 0, offCat = 0, closed = 0, overBudget = 0, chainDup = 0, rounds0 = 0;
  const when = S.outingMoment(sc.when, new Date(2026, 11, 26, 10, 0));
  for (let i = 0; i < ROUNDS; i += 1) {
    const out = S.selectOuting(cands, { budget: sc.budget, exclude: seen, vibe: sc.vibe, when, near: sc.near, distanceOf: sc.near ? (c) => hav(sc.near, c) : null });
    if (!out.picked.length) rounds0 += 1;
    recycled += out.recycled;
    if (out.spent > sc.budget) overBudget += 1;
    const keys = out.picked.map((p) => S.chainKey(p.title)); if (new Set(keys).size < keys.length) chainDup += 1;
    for (const p of out.picked) {
      total += 1; counts.set(p.id, (counts.get(p.id) ?? 0) + 1); seen.add(`venue-${p.id}`);
      if (sc.cats && !sc.cats.includes(p.category)) offCat += 1;
      if (S.openAtTime(p.hours, when) === false) closed += 1;
    }
  }
  const dupRate = (m, n) => (n ? Math.round((1 - m.size / n) * 100) : 0);
  const avgQ = (ids) => { const qs = [...ids].map((id) => S.qualityScore(L.find((x) => x.id === id))); return qs.length ? (qs.reduce((a, b) => a + b, 0) / qs.length).toFixed(2) : '-'; };
  report.push({ scenario: sc.name, pool: cands.length,
    old: { stops: oldTotal, unique: oldSeen.size, duplicatePct: dupRate(oldSeen, oldTotal) },
    now: { stops: total, unique: counts.size, duplicatePct: dupRate(counts, total), recycledStops: recycled, offCategory: offCat, closedAtTime: closed, overBudgetRounds: overBudget, chainDupRounds: chainDup, emptyRounds: rounds0, avgQuality: avgQ(counts.keys()) },
    sample: [...counts.keys()].slice(0, 4).map((id) => L.find((x) => x.id === id).title) });
}
console.log(JSON.stringify(report, null, 1));
fs.mkdirSync(path.join('tools', 'discovery', 'data', 'eval'), { recursive: true }); fs.writeFileSync(path.join('tools', 'discovery', 'data', 'eval', `architect-eval-${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify({ at: new Date().toISOString(), venues: L.length, rounds: ROUNDS, report }, null, 1));
