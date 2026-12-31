// The occasion benchmark on the real catalogue: what the planner proposes for fixed requests.
//   node tools/occasions/bench.mjs [label] [--city oran] [--fresh] [--only date]   -> tools/occasions/out/<label>.json
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
import { catalogue } from '../scenarios/catalogue.mjs';
const arg = process.argv.slice(2); const label = arg.find((a) => !a.startsWith('--')) ?? 'run'; const town = arg.includes('--city') ? arg[arg.indexOf('--city') + 1] : 'algiers'; const only = arg.includes('--only') ? arg[arg.indexOf('--only') + 1] : null;
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-oc-')); if (spawnSync(process.execPath, ['scripts/_build-cjs.mjs', out], { stdio: 'ignore' }).status) process.exit(1);
const D = createRequire(path.join(out, 'x.js'))(path.join(out, 'lib/architect/day.js')); const { cityOf } = createRequire(path.join(out, 'x.js'))(path.join(out, 'lib/places/cities.js'));
export const CASES = [
  ['date-31dec-10000', { date: '2026-12-31', start: '10:00', hours: 12, budget: 10000, who: 'date', people: 2 }],
  ['date-afternoon', { date: '2027-01-09', start: '14:00', hours: 8, budget: 10000, who: 'date', people: 2 }],
  ['first-date', { date: '2027-01-09', start: '15:00', hours: 3, budget: 3000, who: 'date', occasion: 'first_date', people: 2 }],
  ['date-evening', { date: '2027-01-07', start: '18:30', hours: 5, budget: 10000, who: 'date', people: 2 }],
  ['birthday-friends', { date: '2027-01-07', start: '17:00', hours: 5, budget: 7000, who: 'friends', occasion: 'birthday', people: 8 }],
  ['family-saturday', { date: '2027-01-09', start: '10:00', hours: 8, budget: 4000, who: 'family', people: 5 }],
  ['friends', { date: '2027-01-09', start: '14:00', hours: 8, budget: 5000, who: 'friends', people: 4 }],
  ['solo', { date: '2027-01-09', start: '10:00', hours: 5, budget: 3000, who: 'solo', people: 1 }],
  ['visitors', { date: '2027-01-09', start: '09:30', hours: 8, budget: 8000, occasion: 'visitors', people: 2 }],
  ['chill-afternoon', { date: '2027-01-09', start: '14:00', hours: 3, budget: 2000, vibe: 'chill', people: 2 }],
  ['adventure', { date: '2027-01-09', start: '09:30', hours: 8, budget: 5000, vibe: 'outdoors', who: 'friends', people: 4 }],
];
const cat = await catalogue({ fresh: arg.includes('--fresh') }); const extra = process.env.EXTRA ? JSON.parse(fs.readFileSync(process.env.EXTRA, 'utf8')) : [];
const facts = process.env.FACTS ? new Map(JSON.parse(fs.readFileSync(process.env.FACTS, 'utf8')).map((x) => [x.id, x.moments])) : new Map();
const pool = [...cat.venues.map((v) => (facts.has(v.id) ? { ...v, moments: facts.get(v.id) } : v)), ...extra].filter((v) => v.category !== 'travel').map((v) => ({ kind: 'venue', id: v.id, title: v.name, category: v.category, city: v.city, address: v.address, description: v.description, latitude: v.latitude, longitude: v.longitude, imageUrl: v.cover_image_url, rating: v.rating, reviewCount: v.review_count, hours: v.hours, moments: v.moments, tags: v.tags, pricePerPerson: v.price_estimated ? null : v.price_per_person, menuStatus: v.menu_status, hasMenu: !!v.menu, market: 'DZ' }));
const menus = new Map(cat.venues.filter((v) => Array.isArray(v.menu) && v.menu.length).map((v) => [v.id, v.menu])); const res = {};
for (const [name, r] of CASES) { if (only && !name.includes(only)) continue; const plans = Array.from({ length: 12 }, (_, i) => D.planDay(pool, { centre: cityOf(town), market: 'DZ', ...r }, { rng: D.seeded(`${JSON.stringify([r.date, r.start, r.hours, r.budget, r.people, r.vibe ?? 'surprise', r.who ?? null, r.occasion ?? null])}${i}`), menus }));
  res[name] = { req: r, plans: plans.map((p) => ({ cost: p.cost, limits: p.limits, theme: p.theme, stops: p.stops.map((s) => ({ id: s.item.id, name: s.item.title, cat: s.item.category, city: s.item.city, at: D.hhmm(s.arrive), to: D.hhmm(s.leave), open: s.open.state, cost: s.cost, travel: s.travel, role: s.role, why: s.why ?? s.reasons })) })) };
  console.log(`\n# ${name}`); for (const p of res[name].plans.slice(0, 2)) { console.log(` ${p.theme ?? ''} per person ${p.cost.perPerson} known, ${p.cost.unknown} unknown`); for (const s of p.stops) console.log(`   ${s.at}-${s.to} ${s.role ?? ''} ${s.name} [${s.cat}] ${s.open} ${s.cost.kind} ${s.cost.amount ?? ''} ${s.travel ? s.travel.how + s.travel.mins : ''} ${JSON.stringify(s.why ?? [])}`); } }
fs.mkdirSync('tools/occasions/out', { recursive: true }); fs.writeFileSync(`tools/occasions/out/${label}.json`, JSON.stringify(res, null, 1)); fs.rmSync(out, { recursive: true, force: true });
