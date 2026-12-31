// Plans that know what the day is for (lib/occasion). node scripts/_build-cjs.mjs DIR && node scripts/occasion.test.mjs DIR
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const D = path.resolve(process.argv[2]); const r = createRequire(path.join(D, 'x.js'));
const { planDay, seeded, layOut } = r('./lib/architect/day.js'); const { traitsOf } = r('./lib/occasion/traits.js'); const { PROFILES, profileFor } = r('./lib/occasion/profiles.js'); const { worth, shapeOf } = r('./lib/occasion/compose.js'); const { cityAt, readyCities, CITIES } = r('./lib/places/cities.js'); const { outingParams, specFromParams } = r('./lib/architect/outingLink.js');
const all = Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => [d, '8 AM–11 PM']));
let n = 0; const place = (title, category, o = {}) => ({ id: `p${++n}`, kind: 'venue', title, category, market: 'DZ', latitude: 36.75 + (n % 9) * 0.003, longitude: 3.05 + (n % 7) * 0.003, rating: 4.5, reviewCount: 200, hours: all, moments: null, ...o });
const M = (...k) => ({ ...Object.fromEntries(k.map((x) => [x, true])), why: k.map((x) => ({ field: x, from: 'https://example.org', on: '2026-12-31' })) });
const city = [place('Jardin des Oliviers', 'outdoor', { moments: M('garden') }), place('Musée des Arts', 'culture', { moments: M('art') }), place('Belvédère du Port', 'tourism', { moments: M('view', 'sea') }), place('Atelier de poterie', 'culture', { moments: M('make') }), place('Escape Room Alger', 'entertainment'), place('Bowling City', 'entertainment'), place('Parc des enfants', 'outdoor'), place('Forêt de Bainem', 'outdoor'),
  place('Mosquée El Kebir', 'tourism', { reviewCount: 9000, rating: 4.9 }), place('Game Zone', 'entertainment', { reviewCount: 900 }), place('Place des Martyrs', 'tourism', { reviewCount: 5000 }), place('Mémorial du Martyr', 'tourism', { reviewCount: 9000, rating: 4.8 }),
  place('Tacos King', 'restaurant', { reviewCount: 3000, rating: 4.8 }), place('Chez Lila', 'restaurant'), place('La Terrasse', 'restaurant', { moments: M('view') }), place('El Djenina', 'restaurant'), place('Dar Zitoun', 'restaurant'), place('Café des Arts', 'cafe'), place('Coffee Book', 'cafe'), place('Palais du Bey', 'culture', { moments: M('historic', 'notable') })];
const base = { market: 'DZ', date: '2026-12-31', start: '10:00', hours: 12, budget: 10000, people: 2, vibe: 'surprise' };
const run = (o, k = 30) => Array.from({ length: k }, (_, i) => planDay(city, { ...base, ...o }, { rng: seeded(`t${i}`) })); const names = (ps) => new Set(ps.flatMap((p) => p.stops.map((s) => s.item.title)));

// A trait needs evidence, and remembers which.
assert.equal(traitsOf(city[2]).has.view, 'source'); assert.equal(traitsOf(place('Escape Room X', 'entertainment')).has.play, 'name'); assert.deepEqual(Object.keys(traitsOf(place('Chez Lila', 'restaurant')).has), []); assert.deepEqual(Object.keys(traitsOf(place('Le Jardin', 'restaurant')).has), [], 'a name is not a garden'); assert.ok(!('romantic' in traitsOf(city[0]).has));

// THE BENCHMARK: a date, 10,000 DZD, all day.
for (const p of run({ who: 'date' })) {
  assert.ok(p.stops.length <= 5 && p.stops.length >= 3, `${p.stops.length} stops`); const ns = p.stops.map((s) => s.item.title);
  assert.ok(!ns.some((x) => /Mosquée|Game|Place des|Mémorial|Tacos|enfants/.test(x)), ns.join()); assert.equal(p.occasion, 'date'); const g = p.stops.find((s) => s.role === 'golden'); assert.ok(g && /Belvédère/.test(g.item.title), 'the light before sunset goes to the view');
  p.stops.forEach((s, i) => { assert.ok(s.leave > s.arrive); if (i) assert.ok(s.arrive >= p.stops[i - 1].leave, 'no overlap'); }); assert.ok(p.stops.filter((s) => s.role === 'meal').every((s) => s.arrive >= 720)); assert.ok((p.cost.perPerson ?? 0) <= 10000);
}
// Not everything is a date.
assert.ok(![...names(run({ who: 'date' }))].includes('Bowling City')); const bd = run({ occasion: 'birthday', who: 'friends', start: '16:00', hours: 8 }); assert.ok(bd.filter((p) => p.stops.some((s) => /Escape|Bowling|poterie/.test(s.item.title))).length > 20, 'a birthday does something together'); assert.ok(bd.every((p) => p.stops.length <= 3));
const fam = run({ who: 'family' }); assert.ok(names(fam).has('Parc des enfants')); assert.ok(names(run({ who: 'family', occasion: 'birthday' })).has('Parc des enfants')); assert.ok(names(run({ occasion: 'visitors' })).has('Palais du Bey')); const fd = run({ occasion: 'first_date', who: 'date', start: '14:00', hours: 5 }); assert.ok(fd.every((p) => p.stops.length <= 3 && p.stops[0].item.category === 'cafe'), 'a first date starts with a coffee');
// The same request can be reshuffled; the same seed gives the same plan.
assert.ok(new Set(run({ who: 'date' }).map((p) => p.stops.map((s) => s.item.id).join())).size > 3); assert.deepEqual(planDay(city, { ...base, who: 'date' }, { rng: seeded('a') }).stops.map((s) => s.item.id), planDay(city, { ...base, who: 'date' }, { rng: seeded('a') }).stops.map((s) => s.item.id));
// No one and nothing named: an everyday outing, from the same engine.
assert.equal(planDay(city, base, { rng: seeded('a') }).occasion, 'everyday'); assert.equal(profileFor({}).key, 'everyday');
assert.equal(profileFor({ vibe: 'nightlife' }).key, 'night'); assert.notEqual(profileFor({ vibe: 'nightlife', who: 'family' }).key, 'night');
assert.equal(profileFor({ centre: { key: 'oran' } }).key, 'visitors'); assert.equal(profileFor({ centre: { key: 'algiers' } }).key, 'everyday'); assert.equal(profileFor({ centre: { key: 'oran' }, who: 'date' }).key, 'date');
// A place closed at that hour is never proposed; one that never says is said.
const shut = city.map((c) => (c.title === 'Belvédère du Port' ? { ...c, hours: Object.fromEntries(Object.keys(all).map((d) => [d, 'Closed'])) } : c)); assert.ok(!planDay(shut, { ...base, who: 'date' }, { rng: seeded('s') }).stops.some((s) => s.item.title === 'Belvédère du Port'));
const p1 = run({ who: 'date' })[0]; assert.ok(p1.limits.some((l) => l.k === 'mood') || p1.stops.filter((s) => s.role === 'meal').every((s) => s.why.length));
// Nothing suitable: a short plan, not a filled one.
const poor = [place('Mosquée X', 'tourism'), place('Game Zone 2', 'entertainment'), place('Dar El Bahdja', 'restaurant')]; const pp = planDay(poor, { ...base, who: 'date' }, { rng: seeded('z') }); assert.ok(pp.stops.length <= 2 && pp.stops.every((s) => s.item.category === 'restaurant'));
// Every shape has room for its hours, at every hour of the day.
for (const [k, p] of Object.entries(PROFILES)) for (let h = 6; h < 24; h += 1) for (const len of [3, 5, 8, 12]) { const s = shapeOf(p, h * 60, (h + len) * 60, '2026-07-01', { lat: 36.7, lng: 3 }); const most = p.most[len]; assert.ok(s.length <= most, k); s.forEach((x) => assert.ok(x.lo >= h * 60, `${k} ${h}`)); }
assert.equal(worth(city[8], PROFILES.date), null);
// Reopened from its link: same hours, same parts.
const link = specFromParams(outingParams({ ...base, who: 'date', city: 'oran', currency: 'DZD', at: p1.stops.map((s) => s.arrive) }, p1.stops.map((s) => s.item))); assert.equal(link.city, 'oran'); assert.equal(specFromParams({ city: 'paris' }).city, null); const re = layOut(p1.stops.map((s) => s.item), { ...base, who: 'date', at: p1.stops.map((s) => s.arrive) }); assert.deepEqual(re.stops.map((s) => [s.arrive, s.role === 'golden']), p1.stops.map((s) => [s.arrive, s.role === 'golden']));
// Cities.
assert.equal(cityAt(35.7, -0.63).key, 'oran'); assert.equal(cityAt(36.59, 2.44).key, 'tipaza'); assert.equal(cityAt(28, 1), null); assert.equal(CITIES.length, 11); assert.deepEqual(readyCities(Array.from({ length: 8 }, () => ({ latitude: 35.7, longitude: -0.63 }))), [{ key: 'oran', n: 8 }]);
const { cityFaces } = r('./lib/places/cities.js'); const { listOf, listQuery } = r('./lib/discovery/lists.js');
const oran = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: `P${i}`, category: 'tourism', latitude: 35.7, longitude: -0.63, cover_image_url: i > 3 ? 'x' : null, moments: i === 5 ? { notable: true, view: true } : { sea: true } })); assert.equal(cityFaces(oran)[0].face.id, '5'); assert.deepEqual(cityFaces(oran.slice(0, 6)), [], 'too few places: not shown'); assert.deepEqual(cityFaces(oran.map((v) => ({ ...v, cover_image_url: null }))), [], 'no photo: not shown');
const lq = listQuery(listOf('city-oran', 'DZ'), { market: 'DZ' }); assert.equal(lq.near.radiusM, 32000); assert.equal(listOf('city-paris', 'DZ').key, 'loved');
// A place known only by its category cannot carry a day.
assert.ok(!run({ occasion: 'visitors' }).some((p) => p.stops.some((s) => s.why?.[0]?.how === 'kind')));
console.log('occasion: all passed');
// A concert that evening is worth the evening, with dinner before it when there is time.
const gig = { kind: 'event', id: 'gig', title: 'Concert', category: 'music_event', market: 'DZ', startTime: '2027-01-02T19:00:00Z', endTime: '2027-01-02T21:00:00Z', latitude: city[0].latitude, longitude: city[0].longitude, price: 500 }; const nights = Array.from({ length: 30 }, (_, i) => planDay([...city, gig], { ...base, date: '2027-01-02', start: '18:30', hours: 5, who: 'friends' }, { rng: seeded(`g${i}`) })); assert.ok(nights.filter((p) => p.stops.some((s) => s.item.id === 'gig' && s.arrive === 1200)).length >= 10, 'concerts are met'); nights.forEach((p) => p.stops.reduce((t, s) => { assert.ok(s.arrive >= t); return s.leave; }, 0));
console.log('occasion: concerts passed');
// Reopened from its own link, a plan is the same plan: hours, lengths and warnings.
for (const who of [null, 'date', 'friends', 'family']) for (let i = 0; i < 12; i += 1) { const ask = { ...base, start: i % 2 ? '18:30' : '10:00', hours: i % 2 ? 5 : 8, who, vibe: 'surprise', currency: 'DZD' }; const p = planDay(city, ask, { rng: seeded(`r${i}`) }); if (!p.stops.length) continue; const sp = specFromParams(outingParams({ ...ask, at: p.stops.map((s) => s.arrive), stay: p.stops.map((s) => s.leave - s.arrive) }, p.stops.map((s) => s.item))); const q = layOut(p.stops.map((s) => s.item), { ...sp, near: null }); assert.deepEqual(q.stops.map((s) => [s.arrive, s.leave]), p.stops.map((s) => [s.arrive, s.leave])); assert.deepEqual(q.limits.filter((l) => l.k === 'mood'), p.limits.filter((l) => l.k === 'mood')); }
console.log('occasion: reopened plans passed');
// Every reason a stop can carry, and every kind of outing, has its words in each language.
{ const fs = await import('node:fs'); const keys = new Set(Object.values(PROFILES).flatMap((p) => Object.keys(p.want))); for (const l of ['en', 'fr', 'ar']) { const t = fs.readFileSync(`lib/i18n/strings.${l}.js`, 'utf8'); const oc = t.slice(t.indexOf('\n  oc: {'), t.indexOf('\n  },', t.indexOf('\n  oc: {'))); for (const k of keys) assert.ok(oc.includes(`w_${k}:`), `${l}: w_${k}`); for (const k of [...Object.keys(PROFILES), 'chill', 'outdoors']) assert.ok(oc.includes(`l_${k}:`), `${l}: l_${k}`); } }
console.log('occasion: words passed');
