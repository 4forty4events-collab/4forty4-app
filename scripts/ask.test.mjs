// A sentence about an outing goes to the planner that knows occasions (lib/search/ask). node scripts/_build-cjs.mjs DIR && node scripts/ask.test.mjs DIR
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const r = createRequire(path.join(path.resolve(process.argv[2]), 'x.js'));
const { understand } = r('./lib/search/understand.js'); const { isOuting, planAsked, specOf } = r('./lib/search/ask.js');
const all = Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => [d, '8 AM–11 PM']));
let n = 0; const place = (title, category, o = {}) => ({ id: `p${++n}`, kind: 'venue', title, category, market: 'DZ', latitude: 36.75 + (n % 9) * 0.003, longitude: 3.05 + (n % 7) * 0.003, rating: 4.5, reviewCount: 200, hours: all, moments: null, ...o });
const M = (...k) => ({ ...Object.fromEntries(k.map((x) => [x, true])), why: k.map((x) => ({ field: x, from: 'https://example.org', on: '2026-12-31' })) });
const city = [place('Jardin des Oliviers', 'outdoor', { moments: M('garden') }), place('Musée des Arts', 'culture', { moments: M('art') }), place('Belvédère du Port', 'tourism', { moments: M('view', 'sea') }), place('Atelier de poterie', 'culture', { moments: M('make') }), place('Escape Room Alger', 'entertainment'), place('Bowling City', 'entertainment'), place('Parc des enfants', 'outdoor'), place('Forêt de Bainem', 'outdoor'),
  place('Mosquée El Kebir', 'tourism', { reviewCount: 9000, rating: 4.9 }), place('Game Zone', 'entertainment', { reviewCount: 900 }), place('Place des Martyrs', 'tourism', { reviewCount: 5000 }), place('Mémorial du Martyr', 'tourism', { reviewCount: 9000, rating: 4.8 }),
  place('Tacos King', 'restaurant', { reviewCount: 3000, rating: 4.8 }), place('Chez Lila', 'restaurant'), place('La Terrasse', 'restaurant', { moments: M('view') }), place('El Djenina', 'restaurant'), place('Dar Zitoun', 'restaurant'), place('Café des Arts', 'cafe'), place('Coffee Book', 'cafe'), place('Palais du Bey', 'culture', { moments: M('historic', 'notable') })];
const late = Object.fromEntries(Object.keys(all).map((d) => [d, '8 AM–12 AM'])); const at = (title, category, o) => ({ ...place(title, category, o), latitude: 36.7585, longitude: 3.0605 });
const pool = [...city, at('Bar du Port', 'nightlife', { hours: late }), at('Rooftop Lounge', 'nightlife', { hours: late }), at('Glacier Venezia', 'cafe', { hours: late }), at('Poisson du Port', 'restaurant'), at('Hammam Royal', 'wellness'), place('Forêt des Pins', 'outdoor')];
const now = new Date(2026, 11, 28, 14, 0); const U = (s) => understand(s, { now }); const plan = (s) => planAsked(pool, U(s), { now }); const names = (p) => (p?.stops ?? []).map((s) => s.item.title); const cats = (p) => (p?.stops ?? []).map((s) => s.item.category); let k = 0; const ok = (x, m) => { k += 1; assert.ok(x, m); };
// a reason to go out is composed; a place to find is not
for (const s of ['birthday for 8 friends saturday evening in algiers', 'une soirée romantique à Alger vendredi soir', 'Mes ados s’ennuient, une vraie activité samedi']) { const p = plan(s); ok(isOuting(U(s)) && p.spec && p.stops.length >= 2, s); }
for (const s of ['pizza near me', 'sushi hydra', 'pharmacy', 'apprendre la poterie, seule', 'a hammam for two']) ok(!isOuting(U(s)), s);
// what was asked for is in it
let p = plan('romantic date saturday afternoon then dinner'); ok(p.stops.some((s) => s.item.category === 'restaurant' && s.arrive >= 18 * 60), 'dinner is in it');
p = plan('friends friday evening, fish for dinner'); ok(names(p).includes('Poisson du Port'), 'the fish asked for');
p = plan('hiking with 4 friends saturday'); ok(names(p).some((x) => /Forêt/.test(x)), 'a hike is in nature');
// no alcohol, women only: no bar. Teenagers get something to do and no bar either.
for (const s of ['friends saturday evening, no alcohol, dinner', '5 girls women-only evening friday, dinner', 'dinner and activity saturday evening with my teenagers']) ok(!cats(plan(s)).includes('nightlife') && !names(plan(s)).some((x) => /bar|lounge/i.test(x)), s);
ok(U('Mes ados s’ennuient, une activité samedi').teens && specOf(U('a family day saturday with teenagers'), { now }).who === 'friends');
// "different from dinner and cake" asks for neither
let u = U('birthday surprise, 6 girls, something different from just dinner and cake'); ok(!u.wants.includes('dinner') && !u.wants.includes('sweet'));
// something sweet after dinner: only after dinner, on foot, and when it is worth it
const sweet = ['saturday', 'friday', 'thursday', 'wednesday'].map((d) => plan(`romantic dinner ${d} evening, then something sweet`)).filter((x) => names(x).includes('Glacier Venezia')); ok(sweet.length > 0, 'the ice cream asked for'); sweet.forEach((x) => { const i = names(x).indexOf('Glacier Venezia'); const m = x.stops.findIndex((s) => s.item.category === 'restaurant'); ok(m < i || x.stops[i].role !== 'after', 'after dinner'); });
// the day: this evening if there is time, tomorrow when there is not, and never two different answers
ok(specOf(U('romantic evening for two'), { now }).date === '2026-12-28'); const night = new Date(2026, 11, 28, 22, 30); ok(specOf(understand('a date with my girlfriend', { now: night }), { now: night }).moved === true);
assert.deepEqual(names(plan('birthday for 8 friends saturday evening')), names(plan('birthday for 8 friends saturday evening'))); ok(plan('romantic evening saturday, budget 3000').cost.perPerson <= 3000);
// reopened from its link, the parts of the day keep their names
const { layOut } = r('./lib/architect/day.js'); for (const x of sweet) { const again = layOut(x.stops.map((s) => s.item), { ...x.spec, at: x.stops.map((s) => s.arrive), stay: x.stops.map((s) => s.leave - s.arrive) }); ok(x.stops.every((s, i) => s.role !== 'after' || again.stops[i].role === 'after'), 'after dinner stays after dinner'); }
// another city named: the plan and the list are there, never in Algiers; "one night away" and "2 days" are whole days
const oran = [['Musée Zabana', 'culture'], ['Santa Cruz', 'tourism', { moments: M('view') }], ['Jardin Akid', 'outdoor', { moments: M('garden') }], ['Le Front', 'restaurant'], ['Maison Rouge', 'restaurant'], ['El Bahia', 'restaurant'], ['Café Oran', 'cafe'], ['Escape Oran', 'entertainment'], ['Théâtre Alloula', 'culture', { moments: M('show') }], ['Fort Lamoune', 'tourism', { moments: M('historic') }]].map(([a, b, x], i) => ({ ...place(a, b, x), latitude: 35.699 + i * 0.002, longitude: -0.635 }));
const both = [...pool, ...oran]; const inOran = (x) => oran.includes(x.item ?? x); const { recommend } = r('./lib/search/recommend.js');
for (const s of ['date night in Oran friday evening', 'soirée entre amis à Oran samedi', 'سهرة مع الأصدقاء في وهران']) { const x = planAsked(both, U(s), { now }); ok(U(s).city === 'oran' && x?.city === 'oran' && x.stops.length >= 2 && x.stops.every(inOran), s); }
ok(recommend(both, U('restaurants in Oran'), { now }).items.every(inOran) && recommend(both, U('restaurants in Oran'), { now }).items.length > 0 && recommend(both, U('restaurants'), { now }).items.every((x) => !inOran(x)));
ok(!U('birthday in algiers saturday').city && !planAsked(both, U('birthday for 8 friends saturday evening'), { now }).stops.some(inOran));
for (const [s, days] of [['2 days in Oran with friends', 2], ['full weekend for two with one night away', 2], ['trois jours en famille', 3]]) { ok(U(s).days === days, s); } ok(!U('يومين في وهران مع الأصدقاء').rest.length && !U('pottery workshop for two saturday').rest.length); ok(U('weekend with friends').days == null && U('for 2 hours').days == null);
p = planAsked(both, U('full weekend for a couple with one night away'), { now }); ok(p.days.length === 2 && p.days[0].date === '2027-01-01' && p.days[1].date === '2027-01-02'); const ids = p.days.flatMap((d) => d.stops.map((s) => s.item.id)); ok(new Set(ids).size === ids.length, 'no place twice in a weekend');
ok(!cats(plan('romantic dinner saturday evening then dessert')).includes('nightlife'), 'dessert is not a bar'); ok(!isOuting(U('pottery workshop for two then dinner saturday')), 'a workshop is looked up, not guessed');
// "a day in Oran" is a day, not what is left of this afternoon; asked in the afternoon it is tomorrow, and says so
for (const s of ['a day in Oran with friends', 'une journée à Oran en famille']) { const x = specOf(U(s), { now }); ok(U(s).hours >= 8 && x.start === '10:00' && x.moved && x.date === '2026-12-29', s); } ok(U('one day we will go out').hours == null); ok(specOf(U('a day in Oran with friends saturday'), { now }).moved === false);
// "an afternoon and dinner" begins in the afternoon and still ends at a table
for (const s of ['an afternoon and dinner in Oran with friends saturday', 'un après-midi et un dîner à Oran entre amis samedi']) { ok(specOf(U(s), { now }).start <= '16:00', s); const x = planAsked(both, U(s), { now }); ok(x.stops[0].arrive < 17 * 60 && x.stops.some((y) => y.item.category === 'restaurant' && y.arrive >= 18 * 60), s); }
// one great place an hour out of town must not cost the afternoon its dinner
const far = [['Grande Ruine', 'tourism', { moments: M('historic', 'notable', 'nature'), latitude: 35.98, longitude: -0.4 }]].map(([a, b, x]) => ({ ...oran[0], id: 'far', title: a, category: b, ...x })); const small = [...far, ...oran.slice(1, 6)];
for (const s of ['an afternoon and dinner in Oran with friends saturday', 'an afternoon in Oran with friends saturday']) ok(planAsked(small, U(s), { now }).stops.length >= 2, s);
console.log(`ask: ${k} checks passed`);
