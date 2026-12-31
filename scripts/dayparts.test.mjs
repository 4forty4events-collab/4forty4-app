// The time-of-day rules: which part of the day it is, what suits it, and what must not be said.
import assert from 'node:assert/strict'; import path from 'node:path'; import { createRequire } from 'node:module';
const dir = process.argv[2]; const T = createRequire(path.join(dir, 'noop.js'))(path.join(dir, 'lib/time/dayParts.js'));
const at = (h, m = 0, d = '2026-12-29') => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`);
const D = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; const week = (v) => Object.fromEntries(D.map((x) => [x, v]));
const p = (id, category, hours, more = {}) => ({ id, title: id, category, hours: hours ? week(hours) : null, rating: 4.2, ...more });
const ids = (r) => r.map((x) => x.item.id);
assert.deepEqual([5, 9, 11, 12, 16, 17, 20, 21, 23, 0, 3, 4].map((h) => T.partOf(at(h))), ['morning', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'tonight', 'tonight', 'tonight', 'tonight', 'tonight']);
// Algiers: about 17:38 at the end of December, about 20:12 at midsummer
assert.ok(Math.abs(T.sunsetMins(at(12)) - (17 * 60 + 38)) < 8, String(T.sunsetMins(at(12)))); assert.ok(Math.abs(T.sunsetMins(at(12, 0, '2026-06-21')) - (20 * 60 + 12)) < 8);
assert.equal(T.isDark(at(18, 30)), true); assert.equal(T.isDark(at(18, 30, '2026-06-21')), false);
const city = [p('Café', 'cafe', '7 AM–11 PM'), p('Musée', 'culture', '9 AM–5 PM'), p('Jardin', 'outdoor', '8 AM–6 PM'), p('Resto', 'restaurant', '12 PM–11 PM'), p('Fast', 'restaurant', 'Open 24 hours'), p('Blue Lounge', 'nightlife', '6 PM–2 AM'),
  p('Sky Bar', 'nightlife', null), p('Bowling City', 'entertainment', '2 PM–1 AM'), p('Shut early', 'nightlife', '2 PM–9:30 PM'), p('Hôtel', 'hotel', 'Open 24 hours'), p('Conseil Cinéma', 'entertainment', 'Open 24 hours'), p('Fort', 'tourism', 'Open 24 hours')];
let r = ids(T.placesFor(city, 'morning', { now: at(9) })); assert.ok(r[0] === 'Café' && r.includes('Musée') && !r.includes('Resto') && !r.includes('Blue Lounge'), r);
r = ids(T.placesFor(city, 'afternoon', { now: at(14) })); assert.ok(r.includes('Musée') && r.includes('Resto') && !r.includes('Blue Lounge') && !r.includes('Sky Bar'), r);
r = ids(T.placesFor(city, 'evening', { now: at(19) })); assert.ok(r.slice(0, 2).includes('Resto') && !r.includes('Musée') && !r.includes('Jardin') && !r.includes('Fort'), `a fort after dark: ${r}`);
r = ids(T.placesFor([p('Fort', 'tourism', 'Open 24 hours')], 'evening', { now: at(18, 0, '2026-06-21') })); assert.deepEqual(r, ['Fort'], 'in June it is still light');
r = T.placesFor(city, 'tonight', { now: at(22) }); assert.deepEqual(new Set(ids(r)), new Set(['Blue Lounge', 'Bowling City', 'Sky Bar']), ids(r)); // open all night is not a night out
assert.equal(r.at(-1).item.id, 'Sky Bar'); assert.equal(r.at(-1).open.state, 'unknown'); assert.equal(r[0].open.state, 'open');
// evidence lifts a place; without it nothing is claimed
const lit = p('Memorial', 'tourism', 'Open 24 hours', { moments: { lit: true, why: [] } }); assert.deepEqual(ids(T.placesFor([lit, p('Park', 'outdoor', 'Open 24 hours')], 'tonight', { now: at(22) })), ['Memorial']); assert.deepEqual(T.suits(lit, 'tonight').reasons, ['lit']);
const roof = p('A', 'nightlife', '6 PM–2 AM', { rating: 4, moments: { rooftop: true, view: true, why: [] } }); assert.equal(ids(T.placesFor([p('B', 'nightlife', '6 PM–2 AM', { rating: 4.4 }), roof], 'tonight', { now: at(22) }))[0], 'A');
assert.deepEqual(T.suits(p('Vert', 'cafe', '7 AM–2 AM'), 'tonight').score, 0); assert.equal(T.nightKind(p('Club des Pins', 'cafe')), null); assert.equal(T.nightKind(p('Blue Lounge', 'nightlife')).from, 'name');
// after midnight it is still the same night, judged at this minute
assert.deepEqual(ids(T.placesFor(city, 'tonight', { now: at(1, 30) })).filter((x) => x !== 'Sky Bar'), []); assert.ok(ids(T.placesFor(city, 'tonight', { now: at(0, 30) })).includes('Blue Lounge'));
// now and next, nothing said twice, and no "this morning" at midnight
let a = T.dayAhead(city, { now: at(16) }); assert.deepEqual(a.map((x) => [x.part, x.now]), [['afternoon', true], ['evening', false]]); assert.equal(new Set(a.flatMap((x) => ids(x.picks))).size, a.flatMap((x) => x.picks).length);
assert.deepEqual(T.dayAhead(city, { now: at(23) }).map((x) => x.part), ['tonight']);
assert.equal(T.openAt(p('x', 'cafe', '9 AM–6 PM'), at(17, 40), 45).state, 'closed'); assert.equal(T.openAt(p('x', 'cafe', 'ask us'), at(12)).state, 'unknown');
// A beach publishes no hours because it has none: by day it is open air, after dark it is unknown again,
// and a place with a gate (garden, zoo, caves, a museum on a square) is never waved through.
const air = (name, category, h, more) => !!T.openAt(p(name, category, null, more), at(h)).air;
for (const n of ['Chenoua beach', 'Mount Chenoua', 'Plage des Pins', 'El Ourit waterfalls', 'Gouraya National Park', 'Kherrata gorges', 'Lalla Setti plateau', 'Pic des Singes', 'Place des Martyrs', 'Grand Bassin', 'Forêt de bainem', 'شاطئ كتاني رملي 1']) assert.equal(air(n, 'outdoor', 12), true, n);
for (const n of ['El Hartoun Garden', 'Zoo de la plage', 'Beni Add caves', 'Grottes de la plage', 'Beach Club', 'Copemade Garden', 'Edough', "Sables D'or Beach - By Central Park EVENT", 'Musée de la Place', 'Displaced', 'Beach Volleyball Court']) assert.equal(air(n, 'outdoor', 12), false, n);
assert.equal(air('Chenoua beach', 'outdoor', 21), false, 'not after dark'); assert.equal(!!T.openAt(p('Chenoua beach', 'outdoor', null), at(17, 30)).air, false, 'nor when the light goes during the visit'); assert.equal(air('Beach', 'restaurant', 12), false); assert.equal(air('Victoria Falls National Park', 'outdoor', 12, { market: 'ZW' }), false);
assert.equal(T.openAt(p('Plage', 'outdoor', '9 AM–6 PM'), at(12)).state, 'open', 'published hours always come first');
console.log('dayparts: all passed');
