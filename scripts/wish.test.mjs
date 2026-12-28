// Reading a wish, and answering it: the rules, on a small made-up catalogue. The real catalogue is
// tested by tools/scenarios.
import { createRequire } from 'node:module'; import path from 'node:path'; import assert from 'node:assert';
const R = createRequire(path.join(process.env.CJS_DIR ?? process.argv[2], 'x.js')); const at = (f) => R(path.join(process.env.CJS_DIR ?? process.argv[2], f));
const { understand, isWish } = at('lib/search/understand.js'); const { recommend, combine, datedFor, planFor } = at('lib/search/recommend.js');
const now = new Date(2026, 11, 28, 18, 30); const U = (s) => understand(s, { now }); let n = 0; const ok = (c, m) => { assert.ok(c, m); n += 1; }; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n += 1; };
// understood
let u = U('dinner then a view tonight for 4 people under 3000 da'); eq(u.wants, ['dinner', 'view']); eq(u.steps.length, 2); eq(u.people, 4); eq(u.budget, 3000); eq(u.date, '2026-12-28');
eq(U('un musée samedi').date, '2027-01-02'); eq(U('مطعم بيتزا في حيدرة').area, 'hydra'); eq(U('salon de thé').wants, ['coffee'], 'thé is not "the"'); eq(U('not a restaurant, something fun').avoid, ['food']); eq(U('a restaurant but not in Hydra').notArea, 'hydra'); eq(U('quiet café with wifi').unknown, ['quiet', 'wifi']);
for (const name of ['Zephyr Lounge', 'Bardo', 'Le Tantra', '', '??', 'asdf']) ok(!isWish(U(name)), `"${name}" is not a wish`); for (const s of ['pizza', 'où manger ce soir', 'قهوة']) ok(isWish(U(s)), s);
// whole sentences, as people write them
u = U("On est 4 étudiants à Bab Ezzouar, budget total 5000 DA, une sortie sympa après les cours"); eq(u.budget, 1250, 'a total is shared'); eq(u.people, 4); eq(u.area, 'babezzouar'); eq(u.start, '17:30');
eq(U('un café cet après-midi').start, '14:30', '"après-midi" is not midday'); eq(U('we have a free afternoon, a museum please').free, false, 'a free afternoon costs nothing to nobody'); eq(U('مطعم 3000 دج لكل واحد').day ?? null, null, '"each" is not Sunday');
u = U("ma nhebch les malls, habin sortie naturelle f Alger demain, parc wela plage"); eq(u.avoid, ['mall']); eq(u.setting, 'outdoor'); eq(U('somewhere for two, no loud music').moods, ['quiet']); eq(U('dîner entre Hydra ou El Biar').altArea != null, true);
u = U("It's raining and we're tourists staying near Audin, budget 5000 DZD for two"); eq(u.setting, 'indoor'); eq(u.place, 'Audin'); eq(u.budget, 2500); eq(u.occasion, 'visitors'); eq(U('un premier date romantique ce soir').who, 'date'); eq(U('عندنا ساعتين في باب الزوار').hours, 2);
for (const s of ['rani wahdi f Alger centre, win n9der nkharej chwia w nchrob café b 1000 da bark', 'Plan a beautiful romantic date', 'I have 3,000 DA for an outing', 'something unusual in Algiers', 'full day with friends']) ok(isWish(U(s)), s); eq(U('I have 3,000 DA for an outing').budget, 3000);
// answered
const all = (o, c) => Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, `${o} – ${c}`]));
const P = (id, title, category, lat, more = {}) => ({ id, title, category, latitude: lat, longitude: 3.05, rating: 4.4, reviewCount: 200, ...more });
const day = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; const H = (o, c) => day.map((d) => `${d}: ${o} – ${c}`);
const pool = [P('p1', 'Pizza Nour', 'restaurant', 36.75), P('p2', 'Chez Amine', 'restaurant', 36.751), P('p3', 'Le Grand Large', 'restaurant', 36.752), P('m', 'Musée des Beaux Arts', 'culture', 36.753), P('h', 'Hôtel Pizza Palace', 'hotel', 36.75), P('t', 'Pizza Voyages', 'travel', 36.75), P('n', 'Moon Lounge', 'nightlife', 36.75), P('far', 'Pizza Loin', 'restaurant', 36.95)];
const menus = new Map([['p2', [{ name: 'Pizza margherita', price: 600 }]]]); const ask = (s, o = {}) => recommend(pool, U(s), { now, menus, ...o }); const ids = (r) => r.items.map((x) => x.item.id);
eq(ids(ask('pizza')).sort(), ['far', 'p1', 'p2'], 'by name or menu, never a hotel, an agency or a guess'); eq(ask('pizza').items.find((x) => x.item.id === 'p2').why[0].from, 'menu');
ok(!ids(ask('quelque chose en famille')).includes('n'), 'no nightlife for a family'); ok(ids(ask('pizza near me', { coords: { lat: 36.75, lng: 3.05 } })).every((i) => i !== 'far')); ok(ask('pizza near me').needsPlace); eq(ids(ask('sushi')), [], 'nothing is offered in its place');
ok(ask('pizza under 100 da').noPrice > 0, 'an unknown price is said'); const plan = combine(pool, U('musée puis déjeuner demain'), { now, menus }); eq(plan.stops.map((s) => s.want), ['museum', 'lunch']); eq(plan.date, '2026-12-29'); ok(plan.stops[1].arrive >= plan.stops[0].leave); ok(plan.stops[1].arrive >= 11 * 60 + 25 && plan.stops[1].arrive <= 14 * 60 + 30, 'lunch at lunchtime');
// an intention without a list of places becomes an outing made of real ones; what cannot be made is not invented
const more = [...pool, P('v', 'Belvédère Panorama', 'outdoor', 36.7535, { hours: H('8:00 AM', '11:00 PM') }), P('g', 'Escape Game Center', 'entertainment', 36.7515, { hours: H('10:00 AM', '11:00 PM') }), P('mq', 'Grande Mosquée', 'tourism', 36.7512), P('fd', 'Fédération de Tennis', 'sports', 36.7511)];
const idea = planFor(more, U('full day with friends tomorrow'), { now, menus }); ok(idea?.idea && idea.stops.length >= 2, 'a full day has several stops'); eq(new Set(idea.stops.map((x) => x.item.id)).size, idea.stops.length); ok(!idea.stops.some((x) => x.item.id === 'fd'), 'a federation is not an outing'); eq(planFor([], U('full day with friends tomorrow'), { now, menus })?.stops?.length ?? 0, 0);
ok(!recommend(more, U('a walk tomorrow afternoon'), { now, menus }).items.some((x) => x.item.id === 'mq'), 'a mosque is not offered as a walk'); eq(planFor(more, U('pizza'), { now, menus }), null, 'one plain wish stays a list');
// dated
const ev = [{ id: 'a', rawCategory: 'music_event', startTime: '2026-12-29T19:00:00Z', market: 'DZ' }, { id: 'b', rawCategory: 'music_event', startTime: '2026-12-29T19:00:00Z', market: 'DZ', status: 'cancelled' }, { id: 'c', rawCategory: 'sports', startTime: '2026-12-29T09:00:00Z', market: 'DZ' }]; const on = (s) => datedFor(ev, U(s), { bucket: () => 'week', now: now.getTime() }).map((e) => e.id); eq(on('concert demain'), ['a']); eq(on('concert samedi'), []);
console.log(`wish: ${n} checks passed`);
