// The planner's rules, on a small made-up city.
import assert from 'node:assert/strict'; import path from 'node:path'; import { createRequire } from 'node:module';
const dir = process.argv[2]; const rq = createRequire(path.join(dir, 'noop.js')); const D = rq(path.join(dir, 'lib/architect/day.js')); const M = rq(path.join(dir, 'lib/architect/meal.js')); const L = rq(path.join(dir, 'lib/architect/outingLink.js'));
const W = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; const week = (h) => (h ? Object.fromEntries(W.map((d) => [d, h])) : null); let k = 0;
const v = (title, category, hours, more = {}) => ({ kind: 'venue', id: `v${++k}`, title, category, hours: week(hours), market: 'DZ', latitude: 36.77 + (k % 7) * 0.002, longitude: 3.05 + (k % 5) * 0.002, rating: 4.4, reviewCount: 90, imageUrl: 'x', ...more });
const menu = [{ section: 'Pizza', name: 'Pizza reine', price: '900' }, { section: 'Plats', name: 'Couscous', price: '1100' }, { section: 'Boissons', name: 'Jus', price: '200' }];
const city = [v('Café Un', 'cafe', '7 AM–8 PM'), v('Café Deux', 'cafe', '8 AM–11 PM'), v('Musée A', 'culture', '9 AM–5 PM'), v('Musée B', 'culture', '9 AM–12 PM'), v('Jardin', 'outdoor', '8 AM–6 PM'), v('Fort', 'tourism', 'Open 24 hours'), v('Resto Un', 'restaurant', '12 PM–11 PM'), v('Resto Deux', 'restaurant', '12 PM–11 PM', { hasMenu: true }), v('Midi', 'restaurant', '12 PM–3 PM', { hasMenu: true }), v('Blue Lounge', 'nightlife', '7 PM–3 AM'), v('Sky Rooftop', 'nightlife', null), v('Ciné Bowling', 'entertainment', '2 PM–1 AM'), v('Salle de jeux PS5', 'entertainment', 'Open 24 hours')];
const menus = new Map([[city[7].id, menu], [city[8].id, menu]]); const base = { date: '2027-01-02', start: '10:00', hours: 8, budget: 5000, people: 1 };
const run = (r, o = {}) => Array.from({ length: 60 }, (_, i) => D.planDay(city, { ...base, ...r }, { rng: D.seeded(String(i)), menus, ...o }));
for (const p of run({})) { assert.ok(p.stops.length >= 3); const eat = p.stops.filter((s) => s.slot === 'meal'); assert.ok(eat.length >= 1 && eat.every((s) => (s.arrive >= 690 && s.arrive <= 890) || s.arrive >= 1110), 'meals at mealtimes'); assert.equal(new Set(p.stops.map((s) => s.item.id)).size, p.stops.length); p.stops.reduce((a, s) => { assert.ok(s.arrive >= a); return s.leave; }, 0); assert.ok(!p.stops.some((s) => s.item.title === 'Musée B' && s.leave > 720), 'never past closing'); }
// the time asked for decides, not the time now
for (const p of run({ start: '21:30', hours: 4, vibe: 'nightlife' })) assert.ok(p.stops.length && p.stops.every((s) => !['Musée A', 'Jardin', 'Fort', 'Café Un', 'Salle de jeux PS5'].includes(s.item.title)), p.stops.map((s) => s.item.title).join());
assert.ok(run({ start: '21:30', hours: 4 }).some((p) => p.limits.some((l) => l.k === 'hours' && l.names.includes('Sky Rooftop'))), 'unknown hours are said');
for (const p of run({ who: 'family', start: '18:30' })) assert.ok(!p.stops.some((s) => s.item.category === 'nightlife'));
for (const p of run({ budget: 1000 })) { assert.ok(p.cost.perPerson <= 1000); }
const priced = run({ people: 4 }).find((p) => p.cost.known); assert.equal(priced.cost.group, priced.cost.perPerson * 4); assert.ok(priced.stops.find((s) => s.meal).cost.kind === 'menu');
assert.ok(run({}).every((p) => p.cost.unknown === p.stops.filter((s) => s.cost.amount == null).length && (!p.cost.unknown || p.limits.some((l) => l.k === 'prices'))));
// a category guess is not a price; a real 0 is free
assert.equal(D.priceOf({ pricePerPerson: 0, priceEstimated: true }).kind, 'unknown'); assert.equal(D.priceOf({ pricePerPerson: 0 }).kind, 'free');
// same request, same plan; the next try differs
const a = D.planDay(city, base, { rng: D.seeded('x'), menus }); assert.deepEqual(a.stops.map((s) => s.item.id), D.planDay(city, base, { rng: D.seeded('x'), menus }).stops.map((s) => s.item.id));
const again = D.layOut(a.stops.map((s) => s.item), { ...base, at: a.stops.map((s) => s.arrive) }, { menus }); assert.deepEqual(again.stops.map((s) => s.arrive), a.stops.map((s) => s.arrive), 'a reopened link keeps its times'); assert.equal(again.cost.perPerson, a.cost.perPerson);
// an older link has no times of its own: the everyday layout gives them, the same each time
const plainA = D.planDay(city, { ...base, plain: true }, { rng: D.seeded('x'), menus }); assert.deepEqual(D.layOut(plainA.stops.map((s) => s.item), base, { menus }).stops.map((s) => s.arrive), plainA.stops.map((s) => s.arrive));
// an event is met at its own hour
const ev = { kind: 'event', id: 'e1', title: 'Concert', category: 'music_event', market: 'DZ', startTime: '2027-01-02T19:00:00Z', endTime: '2027-01-02T21:00:00Z', latitude: 36.772, longitude: 3.052, price: 500 };
const withEv = Array.from({ length: 60 }, (_, i) => D.planDay([...city, ev], { ...base, start: '18:30', hours: 5 }, { rng: D.seeded(`e${i}`), menus })).filter((p) => p.stops.some((s) => s.item.id === 'e1')); assert.ok(withEv.length); assert.ok(withEv.every((p) => p.stops.find((s) => s.item.id === 'e1').arrive === 1200));
// dates and links
const at = (h, m = 0) => new Date(2026, 11, 29, h, m); assert.deepEqual(D.resolveWhen({ when: 'weekend' }, at(9)), { date: '2027-01-02', start: '10:00', hours: 5, past: false }); assert.equal(D.resolveWhen({ when: 'tonight' }, at(22, 10)).start, '22:15'); assert.equal(D.resolveWhen({ date: '2026-12-30', start: '08:00' }, at(22)).start, '08:00', 'tomorrow morning stays tomorrow morning'); assert.equal(D.resolveWhen({ date: '2026-12-01', start: '08:00' }, at(9)).past, true);
const link = L.outingParams({ ...base, vibe: 'chill', people: 4, occasion: 'birthday', start: '18:30' }); const back = L.specFromParams(link); assert.deepEqual([back.date, back.start, back.hours, back.people, back.occasion], ['2027-01-02', '18:30', 8, 4, 'birthday']); assert.equal(L.specFromParams({ d: '2027-13-40', t: '99:00', n: '9999', h: '7' }).people, 30);
assert.equal(M.composeMeal(menu, () => 0, { max: 100 }), null); assert.ok(M.composeMeal(menu, () => 0, { max: 1000 }).total <= 1000);
console.log('day: all passed');
