// The planner on the real catalogue (read-only, public key): fixed scenarios, many rounds, and
// numbers for everything that can go wrong. Not part of `npm test` (needs the network).
//   node scripts/_build-cjs.mjs DIR && node scripts/day.eval.mjs DIR
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const dir = process.argv[2]; const req = createRequire(path.join(dir, 'noop.js')); const D = req(path.join(dir, 'lib/architect/day.js')); const S = req(path.join(dir, 'lib/architect/select.js')); const { hoursStatus } = req(path.join(dir, 'lib/live/venueHours.js')); const { suits, partOf, isDark, nightKind } = req(path.join(dir, 'lib/time/dayParts.js'));
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^EXPO_PUBLIC_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const get = async (q, r) => { const x = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY, Range: r } }); if (!x.ok) throw new Error(await x.text()); return x.json(); };
const cache = path.join(dir, 'day-eval.json'); let raw;
if (fs.existsSync(cache)) raw = JSON.parse(fs.readFileSync(cache, 'utf8'));
else { const cols = 'id,name,category,latitude,longitude,cover_image_url,rating,review_count,price_per_person,price_estimated,hours,menu_status,city'; const [a, b, c, d, m] = await Promise.all([...[0, 1, 2, 3].map((i) => get(`venues?select=${cols}&is_stub=eq.false&market=eq.DZ&category=neq.travel&order=id`, `${i * 1000}-${i * 1000 + 999}`)), get('venues?select=id,menu&is_stub=eq.false&market=eq.DZ&menu=not.is.null', '0-999')]); raw = { v: [...a, ...b, ...c, ...d], m }; fs.writeFileSync(cache, JSON.stringify(raw)); }
const L = raw.v.map((v) => ({ kind: 'venue', id: v.id, title: v.name, category: v.category, latitude: v.latitude, longitude: v.longitude, imageUrl: v.cover_image_url, rating: v.rating, reviewCount: v.review_count, hours: v.hours, pricePerPerson: v.price_estimated ? null : v.price_per_person, priceEstimated: false, hasMenu: ['scraped', 'manual'].includes(v.menu_status), market: 'DZ' }));
const menus = new Map(raw.m.filter((x) => Array.isArray(x.menu) && x.menu.length).map((x) => [x.id, x.menu]));
const MARTYRS = { lat: 36.7856, lng: 3.0607 }; const HYDRA = { lat: 36.7447, lng: 3.0421 };
const CASES = [
  ['Early morning, solo', { date: '2027-01-02', start: '07:30', hours: 4, budget: 2000, who: 'solo' }], ['Late morning into lunch', { date: '2027-01-02', start: '10:30', hours: 5, budget: 4000 }],
  ['Afternoon, family of 5, near Martyrs', { date: '2027-01-02', start: '14:00', hours: 5, budget: 2500, who: 'family', people: 5, near: MARTYRS }], ['Around sunset, a date', { date: '2027-01-07', start: '16:45', hours: 5, budget: 6000, who: 'date', people: 2, near: HYDRA }],
  ['Evening, friends', { date: '2027-01-07', start: '18:30', hours: 5, budget: 5000, who: 'friends', people: 6 }], ['Late night', { date: '2027-01-07', start: '21:30', hours: 4, budget: 6000, vibe: 'nightlife', people: 4 }], ['After midnight', { date: '2027-01-08', start: '00:30', hours: 3, budget: 6000, vibe: 'nightlife' }],
  ['A whole day, visitors', { date: '2027-01-03', start: '09:30', hours: 12, budget: 8000, occasion: 'visitors', people: 2 }], ['Food day', { date: '2027-01-03', start: '11:30', hours: 8, budget: 5000, vibe: 'foodie' }], ['Culture', { date: '2027-01-03', start: '09:30', hours: 6, budget: 3000, vibe: 'culture' }],
  ['Outdoors in June', { date: '2027-06-19', start: '09:30', hours: 8, budget: 3000, vibe: 'outdoors' }], ['Very small budget', { date: '2027-01-02', start: '11:30', hours: 5, budget: 500 }], ['Friday midday', { date: '2027-01-08', start: '12:00', hours: 5, budget: 4000 }], ['Birthday', { date: '2027-01-07', start: '17:00', hours: 6, budget: 7000, occasion: 'birthday', people: 8 }],
];
const ROUNDS = 40; const out = []; const all = { stops: 0, closed: 0, unknown: 0, over: 0, dupIn: 0, chain: 0, dish: 0, unsuited: 0, clash: 0, price: {} , empty: 0 };
for (const [name, r] of CASES) {
  const seen = new Map(); let stops = 0; const bad = { closed: 0, over: 0, dup: 0, chain: 0, unsuited: 0, clash: 0, dish: 0 }; let unknown = 0; let empty = 0; let mealMiss = 0; let len = 0; const price = {}; const shown = new Set(); let rep = 0; let sample; let ms = 0;
  for (let i = 0; i < ROUNDS; i += 1) {
    const t0 = performance.now(); const p = D.planDay(L, r, { rng: D.seeded(`${name}${i}`), exclude: i < 8 ? shown : new Set(), menus }); ms = Math.max(ms, performance.now() - t0); if (!p.stops.length) { empty += 1; continue; } sample ??= p; len += p.stops.length;
    const ids = p.stops.map((s) => s.item.id); if (new Set(ids).size < ids.length) bad.dup += 1; const ch = ids.map((_, k) => S.chainKey(p.stops[k].item.title)); if (new Set(ch).size < ch.length) bad.chain += 1; if (p.cost.perPerson > r.budget) bad.over += 1;
    const mains = p.stops.filter((s) => s.meal).map((s) => s.meal.items[0].name.split(' ')[0].toLowerCase()); if (new Set(mains).size < mains.length) bad.dish += 1;
    let prev = 0; for (const s of p.stops) {
      stops += 1; if (i < 8 && shown.has(`venue-${s.item.id}`)) rep += 1; shown.add(`venue-${s.item.id}`); seen.set(s.item.id, 1); price[s.cost.kind] = (price[s.cost.kind] ?? 0) + 1; if (s.open.state === 'unknown') unknown += 1; if (s.arrive < prev) bad.clash += 1; prev = s.leave;
      const w = D.atMin(r.date, s.arrive); const st = hoursStatus(s.item.hours, w); if (st && (!st.open || (st.closesInMins != null && st.closesInMins < s.leave - s.arrive))) bad.closed += 1;
      const part = partOf(w); if (s.slot === 'do' && suits(s.item, part, { dark: isDark(w) }).score < 0.3) bad.unsuited += 1; if (part === 'tonight' && s.slot === 'do' && !nightKind(s.item) && s.item.category !== 'entertainment') bad.unsuited += 1;
    }
    const a = +r.start.slice(0, 2) * 60 + +r.start.slice(3); const e = a + r.hours * 60; if (((a <= 12 * 60 + 30 && e >= 14 * 60) || (a <= 19.5 * 60 && e >= 21.5 * 60)) && !p.stops.some((s) => s.slot === 'meal')) mealMiss += 1;
  }
  for (const k of Object.keys(price)) all.price[k] = (all.price[k] ?? 0) + price[k]; all.stops += stops; all.unknown += unknown; all.closed += bad.closed; all.over += bad.over; all.dupIn += bad.dup; all.chain += bad.chain; all.dish += bad.dish; all.unsuited += bad.unsuited; all.clash += bad.clash; all.empty += empty;
  out.push({ name, stopsPerPlan: +(len / (ROUNDS - empty || 1)).toFixed(1), places: seen.size, repeatsIn8Reshuffles: rep, hoursUnknownPct: Math.round(100 * unknown / (stops || 1)), ...bad, mealMissed: mealMiss, empty, ms: Math.round(ms) });
  console.log(`\n${name} (${r.date} ${r.start}, ${r.hours} h, ${r.budget} DA)`); for (const s of sample?.stops ?? []) console.log(`  ${D.hhmm(s.arrive)}-${D.hhmm(s.leave)} ${s.slot.padEnd(4)} ${s.item.title} [${s.item.category}] ${s.open.state} ${s.cost.kind}${s.cost.amount != null ? ` ${s.cost.amount}` : ''}${s.travel ? ` · ${s.travel.how} ${s.travel.mins}m` : ''}`); if (sample) console.log(`  per person ${sample.cost.perPerson}, group ${sample.cost.group}; ${sample.limits.map((l) => l.k).join(', ')}`);
}
console.table(out); console.log(all, `catalogue ${L.length}, with menus ${menus.size}, priced ${L.filter((x) => D.priceOf(x).amount != null).length}, hours ${L.filter((x) => x.hours).length}`);
fs.mkdirSync('tools/discovery/data/eval', { recursive: true }); fs.writeFileSync('tools/discovery/data/eval/day-eval.json', JSON.stringify({ at: new Date().toISOString(), rounds: ROUNDS, out, all }, null, 1));
