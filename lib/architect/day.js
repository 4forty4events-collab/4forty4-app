// The planner: a day (or an evening) with real times. Pure; rng is injectable.
//
// It is asked for a date, a starting time, a length, a number of people and a budget, and
// everything is judged at the time the person will BE there, never at the current time:
//   - a place known to be closed then, or closing before the visit is over, is left out;
//   - a place whose hours nobody publishes may be used by day, is told apart, and is never
//     used for a late stop unless it is a night place;
//   - what suits the hour comes from lib/time/dayParts, so a plan moves from morning to
//     evening the way a day does, and "late" is not taken for "good at night";
//   - lunch and dinner fall at mealtimes, never twice the same kind of dish, chain or place;
//   - prices are added up by how well they are known: from a menu, from the listing, an
//     estimate, free, or not known. Unknown is said, and never counted as nothing.
// Visit lengths are planning defaults and travel times are estimates from distance: the
// screen says "about". No fare is given, because we hold none.
import { hoursStatus } from '../live/venueHours';
import { haversineM } from '../geo';
import { GAMES, inTheOpen, isDark, nightKind, partOf, suits, sunsetMins } from '../time/dayParts';
import { DWELL } from '../moment/moment';
import { chainKey, eligible, NIGHT_NAME, qualityScore } from './select';
import { composeMeal, dishKey, MEAL_CATEGORIES } from './meal';
import { composeOccasion, shapeOf, sunAt, worth } from '../occasion/compose';
import { profileFor } from '../occasion/profiles';
import { traitsOf, winding } from '../occasion/traits';
import { cityAt } from '../places/cities';

export const STARTS = { morning: '09:30', afternoon: '14:00', evening: '18:30', tonight: '21:00' };
export const LENGTHS = [3, 5, 8, 12];
const min = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
export const atMin = (date, m) => { const [y, mo, d] = date.split('-').map(Number); return new Date(y, mo - 1, d, 0, m); };
export const hhmm = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// A request's day and hour on the market's clock. An older link's "tonight"/"weekend"/"daytime"
// becomes a real date; a start that has already gone by today moves to the next quarter hour.
export function resolveWhen(req, now) {
  const soon = (m) => Math.ceil((m + 5) / 15) * 15; const today = ymd(now); const nowMin = now.getHours() * 60 + now.getMinutes(); const plus = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  let { date, start, hours = 5 } = req;
  if (!date) {
    if (req.when === 'weekend') { date = plus((6 - now.getDay() + 7) % 7); start = '10:00'; } else if (req.when === 'daytime') { date = nowMin >= 15 * 60 ? plus(1) : today; start = '10:00'; } else { date = today; start = '20:00'; hours = 4; }
  }
  start ??= '10:00'; if (date === today && min(start) < nowMin - 10) start = soon(nowMin) < 1440 ? hhmm(soon(nowMin)) : '23:45';
  return { date, start, hours, past: date < today };
}
// The same request gives the same first plan (so a refresh or a shared link agrees with itself).
export function seeded(text) { let h = 2166136261; for (const c of String(text)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const walk = (m) => m <= 1500; const metres = (a, b) => (a?.lat == null || b?.lat == null ? null : haversineM(a, b));
const posOf = (v) => (v?.latitude != null && v?.longitude != null ? { lat: v.latitude, lng: v.longitude } : null);
// Minutes between two stops: on foot when near, else by road at a city pace, with a margin.
// Beyond a city's own streets the road is quicker: the first 8 km at 24 km/h, the rest at 50.
// Mountain and coast roads wind: half as long again.
export function travel(m, winding = false) { if (m == null) return null; if (walk(m)) return { how: 'walk', mins: Math.max(2, Math.round((m * 1.3) / 75)) }; const km = (m * 1.35) / 1000; return { how: 'road', mins: Math.round(Math.min(km, 8) / 24 * 60 + Math.max(0, km - 8) / (winding ? 33 : 50) * 60) + 8 }; }

const VIBE = {
  foodie: { restaurant: 3, cafe: 2, culture: 0.8, tourism: 0.8 }, culture: { culture: 3, tourism: 3, cafe: 0.8 }, outdoors: { outdoor: 3, sports: 1.2, tourism: 1.6 },
  chill: { cafe: 2.5, wellness: 2.5, outdoor: 1.5 }, nightlife: { nightlife: 3, entertainment: 1.8 },
};
const WHO = { solo: { cafe: 1.3, culture: 1.3 }, date: { restaurant: 1.2, outdoor: 1.2, tourism: 1.2 }, friends: { entertainment: 1.5, nightlife: 1.3, sports: 1.2 }, family: { outdoor: 1.6, entertainment: 1.4, culture: 1.2, nightlife: 0 } };
const OCCASION = { birthday: { restaurant: 1.3, entertainment: 1.5 }, visitors: { tourism: 2, culture: 1.8 }, celebration: { restaurant: 1.4, nightlife: 1.2 } };
export const OCCASIONS = ['first_date', 'birthday', 'celebration', 'visitors'];
const ADULT = /chicha|shisha|hookah|\blounge\b|\bbar\b|\bpub\b|\bclub\b/i;
const DO = { morning: ['culture', 'tourism', 'outdoor', 'wellness'], afternoon: ['culture', 'tourism', 'outdoor', 'entertainment', 'wellness', 'shopping'], evening: ['entertainment', 'nightlife', 'outdoor', 'tourism', 'culture'], tonight: ['nightlife', 'entertainment', 'outdoor', 'tourism'] };

// How well a price is known. A stored 0 that is itself an estimate means nobody knows.
// Reading a menu stores its cheapest line as the price (a 30 DA coffee): where a meal starts, not what a
// person pays. It is shown as "From", and never counted as the cost of a visit.
export const isFromPrice = (v) => ['manual', 'scraped'].includes(v?.menuStatus) && v.pricePerPerson != null && Number(v.pricePerPerson) > 0 && !v.priceEstimated;
export function priceOf(v) {
  if (v.kind === 'event') return v.price != null ? { kind: Number(v.price) === 0 ? 'free' : 'listed', amount: Number(v.price) } : v.tags?.includes?.('free') ? { kind: 'free', amount: 0 } : { kind: 'unknown', amount: null };
  const p = v.pricePerPerson; if (p == null || (Number(p) === 0 && v.priceEstimated)) return { kind: 'unknown', amount: null };
  if (isFromPrice(v)) return { kind: 'unknown', amount: null, from: Number(p) };
  return Number(p) === 0 ? { kind: 'free', amount: 0 } : { kind: v.priceEstimated ? 'estimated' : 'listed', amount: Number(p) };
}
// What a meal usually costs, from the menus we hold: the middle half of one composed meal per
// menu. A guide for stops whose own price nobody publishes, always shown with the number of menus.
export function mealGuide(menus) {
  const t = [...(menus ?? new Map())].map(([id, m]) => composeMeal(m, seeded(id))?.total).filter((n) => n >= 150).sort((a, b) => a - b); if (t.length < 12) return null;
  const at = (q) => Math.round(t[Math.floor((t.length - 1) * q)] / 50) * 50; return { low: at(0.25), high: at(0.75), n: t.length };
}
// What the plan costs one person and the group, by how well each part is known.
export function costOf(stops, people = 1, guide = null) {
  const c = { menu: 0, listed: 0, estimated: 0, unknown: 0, free: 0 }; for (const s of stops) { if (s.cost.amount == null) c.unknown += 1; else if (s.cost.kind === 'free') c.free += 1; else c[s.cost.kind] += s.cost.amount; }
  const known = c.menu + c.listed; const perPerson = known + c.estimated; return { perPerson, known, estimated: c.estimated, unknown: c.unknown, free: c.free, group: perPerson * people, people, guide: guide && stops.some((s) => s.slot === 'meal' && s.cost.amount == null) ? { ...guide, meals: stops.filter((s) => s.slot === 'meal' && s.cost.amount == null).length } : null };
}

function openThen(v, when, need) {
  if (v.kind === 'event') return { state: 'open' };
  const st = hoursStatus(v.hours, when); if (!st) return inTheOpen(v, when, need) ? { state: 'unknown', air: true } : { state: 'unknown' }; if (!st.open) return { state: 'closed' };
  return st.closesInMins != null && st.closesInMins < need ? { state: 'closed' } : { state: 'open', closes: st.closesInMins == null ? null : hhmm(when.getHours() * 60 + when.getMinutes() + st.closesInMins) };
}

// req: { date, start, hours, budget, people, vibe, who, occasion, near }
// Returns { stops: [{ item, slot, arrive, leave, travel, open, cost, meal?, reasons }], cost, limits, … }
export function planDay(cands, req, { rng = Math.random, exclude = new Set(), stale = new Set(), menus = null } = {}) {
  const { date, budget = Infinity, vibe = 'surprise', who = null, occasion = null, near = null, people = 1 } = req;
  const start = min(req.start ?? STARTS.morning); const end = start + (req.hours ?? 5) * 60; const maxStops = Math.min(7, Math.max(2, Math.ceil((end - start) / 95)));
  const key = (c) => `${c.kind}-${c.id}`; const limits = []; const guide = mealGuide(menus); const centre = req.near ? null : req.centre ?? null;
  const pool = eligible(centre ? cands.filter((c) => { const p = posOf(c); return !p || (metres(centre, p) < (centre.km ?? 30) * 1000 && (!centre.key || cityAt(p.lat, p.lng)?.key === centre.key)); }) : cands, { vibe: vibe === 'outdoors' ? 'outdoors' : null }).filter((c) => !(who === 'family' && (c.category === 'nightlife' || ADULT.test(c.title))));
  if (!req.plain) { const p = planOccasion(pool, req, { rng, exclude, stale, menus, guide, start, end }); if (p) return p; if (req.walk || req.indoor) return finish([], { ...req, start: hhmm(start), end, budget, people }, { limits: [{ k: req.walk ? 'walkNone' : 'indoorNone' }], pool: pool.length, guide }); }
  const stops = []; const used = new Set(); const chains = new Set(); const dishes = new Set(); const count = {}; let t = start; let pos = near; let spent = 0; let recycled = 0; const eaten = { lunch: false, dinner: false };

  let fixed = null;
  const need = (c) => (c.kind === 'event' ? Math.min(180, c.endTime ? (Date.parse(c.endTime) - Date.parse(c.startTime)) / 60e3 : 90) : DWELL[c.category] ?? 60);
  const eventMin = (c) => { const d = new Date(Date.parse(c.startTime) + (c.market === 'ZW' ? 2 : 1) * 3600e3); return d.toISOString().slice(0, 10) === date && c.startTimeKnown !== false ? d.getUTCHours() * 60 + d.getUTCMinutes() : null; };
  const score = (c, slot) => {
    if (used.has(key(c)) || chains.has(chainKey(c.title))) return null;
    const cat = c.category; if (cat !== 'cafe' && (count[cat] ?? 0) >= (cat === 'restaurant' ? 2 : vibe === 'culture' || vibe === 'outdoors' || vibe === 'nightlife' ? 3 : 1)) return null;
    if (cat === 'cafe' && (count.cafe ?? 0) >= 2) return null; if (stops.at(-1)?.item.category === cat && !(cat === 'nightlife' || (vibe === 'culture' && cat === 'culture'))) return null;
    const m = metres(pos, posOf(c)); if (pos && m != null && m > (stops.length ? (t % 1440 >= 21 * 60 || t % 1440 < 300 ? 6000 : 9000) : 20000)) return null;
    const trip = stops.length || near ? travel(m) : null; let arrive = t + (stops.length ? trip?.mins ?? 20 : 0); const stay = need(c);
    if (c.kind === 'event') return null; // events are appointments, placed below
    if (arrive + stay > end + 25) return null; if (fixed && arrive + stay + (travel(metres(posOf(c), posOf(fixed.c)))?.mins ?? 20) > fixed.at + 5) return null;
    const when = atMin(date, arrive); const part = partOf(when); const open = openThen(c, when, stay); if (open.state === 'closed') return null;
    const s = suits(c, part, { dark: isDark(when) }); let fit = s.score;
    if (slot === 'meal') { fit = 1; if (part === 'tonight' && open.state !== 'open') return null; } else if (slot === 'cafe') fit = Math.max(fit, part === 'tonight' ? 0 : 0.6);
    if (fit < 0.3) return null;
    if (open.state === 'unknown' && part === 'tonight' && !nightKind(c)) return null;
    const price = priceOf(c); if (price.amount != null && spent + price.amount > budget) return null;
    let w = qualityScore(c) ** 2 * fit * (open.air ? 0.8 : open.state === 'unknown' ? 0.35 : 1) * (VIBE[vibe]?.[cat] ?? (VIBE[vibe] ? 0.5 : 1)) * (WHO[who]?.[cat] ?? 1) * (OCCASION[occasion]?.[cat] ?? 1);
    if (cat === 'wellness' && vibe !== 'chill') w *= 0.2; if (GAMES.test(c.title)) w *= who === 'family' || who === 'friends' ? 0.4 : 0.1;
    if (pos && m != null) w *= Math.exp(-m / 2500); else if (pos) w *= 0.15; if (slot === 'meal' && c.hasMenu) w *= 1.6; if (slot === 'meal' && part !== 'afternoon' && NIGHT_NAME.test(c.title)) w *= 1.1;
    return w > 0 ? { c, w, arrive, leave: arrive + stay, trip, open, price, reasons: s.reasons, m } : null;
  };
  const choose = (slot, cats) => {
    const all = pool.filter((c) => cats.includes(c.category)).map((c) => score(c, slot)).filter(Boolean); if (!all.length) return null;
    const fresh = all.filter((x) => !exclude.has(key(x.c))); const list = (fresh.length ? fresh : all).sort((a, b) => b.w - a.w).slice(0, 14); let r = rng() * list.reduce((a, x) => a + x.w, 0); const hit = list.find((x) => (r -= x.w) <= 0) ?? list[0];
    if (!fresh.length) recycled += 1; return hit;
  };
  const place = (slot, x) => {
    let cost = x.price; let meal = null; const menu = slot !== 'do' && menus?.get(x.c.id);
    if (menu) { meal = composeMeal(menu, seeded(`${x.c.id}${date}`), { max: budget - spent, avoid: dishes }); if (!meal) { used.add(key(x.c)); return false; } cost = { kind: 'menu', amount: meal.total }; meal.items.slice(0, 1).forEach((d) => dishes.add(dishKey(d.name))); }
    stops.push({ item: x.c, slot, arrive: x.arrive, leave: x.leave, travel: stops.length ? x.trip : null, distanceM: x.m, open: x.open, cost, meal, reasons: x.reasons });
    used.add(key(x.c)); chains.add(chainKey(x.c.title)); count[x.c.category] = (count[x.c.category] ?? 0) + 1; spent += cost.amount ?? 0; t = x.leave; pos = posOf(x.c) ?? pos; return true;
  };

  // Something with its own hour that day is an appointment: the rest is arranged around it.
  const evs = pool.filter((c) => c.kind === 'event').map((c) => ({ c, at: eventMin(c), price: priceOf(c) })).filter((x) => x.at != null && x.at >= start && x.at + Math.min(60, need(x.c)) <= end + 25 && (x.price.amount ?? 0) <= budget && (!VIBE[vibe] || VIBE[vibe][x.c.category] || (vibe === 'nightlife' && x.at >= 18 * 60)) && !exclude.has(key(x.c)) && (!near || (metres(near, posOf(x.c)) ?? 0) < 15000));
  if (evs.length && rng() < 0.75) fixed = evs[Math.floor(rng() * evs.length)];
  const keep = () => { const { c, at, price } = fixed; fixed = null; const m = metres(pos, posOf(c)); const trip = travel(m); return place('do', { c, arrive: at, leave: at + need(c), trip, open: { state: 'open' }, price, reasons: [], m }); };
  for (let guard = 0; guard < 24 && stops.length < maxStops && t < end - 30; guard += 1) {
    if (fixed && fixed.at - t <= 45) { keep(); continue; }
    const clock = t % 1440; const part = partOf(atMin(date, t)); const last = stops.at(-1);
    const meal = clock >= 11 * 60 + 40 && clock <= 14 * 60 + 30 && !eaten.lunch ? 'lunch' : clock >= 18 * 60 + 45 && clock <= 22 * 60 + 15 && !eaten.dinner ? 'dinner' : null;
    const order = [];
    if (meal) order.push(['meal', ['restaurant']]);
    if (vibe === 'foodie' && last?.item.category !== 'cafe') order.push(['cafe', ['cafe']]);
    if (!meal && !(count.cafe) && ((part === 'morning' && !stops.length && rng() < 0.5) || (part === 'afternoon' && clock >= 15 * 60 + 30 && stops.length))) order.push(['cafe', ['cafe']]);
    if (vibe === 'chill') order.push(['cafe', ['cafe', 'wellness']]);
    order.push(['do', [...DO[part], ...(vibe === 'outdoors' ? ['sports'] : [])]], ['cafe', ['cafe']]);
    let done = false; for (const [slot, cats] of order) { const x = choose(slot, cats); if (x && (done = place(slot, x))) { if (meal && slot === 'meal') eaten[meal] = true; break; } if (x && !done) { done = null; break; } }
    if (done === null) continue; // the menu had nothing within what is left: try another place
    if (!done) { if (meal && !fixed) eaten[meal] = 'none'; else if (fixed) keep(); else break; }
  }
  if (fixed && fixed.at >= t) keep();
  return finish(stops, { ...req, start: hhmm(start), end, budget, people }, { limits, recycled, eaten, pool: pool.length, guide });
}

// Someone, or something to mark: the plan is built for that (lib/occasion). Events with an hour that day
// may be at its heart. Meals are then read from the menus we hold, inside what is left to spend.
function planOccasion(pool, req, { rng, exclude, stale, menus, guide, start, end }) {
  const { date, budget = Infinity, people = 1 } = req; const shift = (c) => (c.market === 'ZW' ? 2 : 1) * 3600e3;
  const events = pool.filter((c) => c.kind === 'event' && c.startTimeKnown !== false && c.startTime).map((c) => { const d = new Date(Date.parse(c.startTime) + shift(c)); return { c, at: d.toISOString().slice(0, 10) === date ? d.getUTCHours() * 60 + d.getUTCMinutes() : null, stay: Math.round(Math.min(180, c.endTime ? (Date.parse(c.endTime) - Date.parse(c.startTime)) / 60e3 : 90)) }; }).filter((x) => x.at != null && x.at >= start && x.at + 45 <= end);
  const r = composeOccasion(pool, req, { rng, exclude, stale, start, end, travel, priceOf, atMin, events }); if (!r) return null;
  let spent = 0; const dishes = new Set(); const stops = r.stops.map((s) => { let cost = s.price; let meal = null; const menu = s.slot !== 'do' && menus?.get(s.item.id);
    if (menu) { meal = composeMeal(menu, seeded(`${s.item.id}${date}`), { max: budget - spent, avoid: dishes }); if (meal) { cost = { kind: 'menu', amount: meal.total }; meal.items.slice(0, 1).forEach((d) => dishes.add(dishKey(d.name))); } } spent += cost.amount ?? 0;
    return { item: s.item, slot: s.slot, role: s.role, arrive: s.arrive, leave: s.leave, travel: s.trip, distanceM: s.m, open: s.open, cost, meal, reasons: [], why: s.why, rated: s.rated }; });
  const limits = []; const bare = stops.filter((s) => s.slot !== 'do' && !s.why.length).map((s) => s.item.title); if (bare.length) limits.push({ k: 'mood', names: bare }); if (r.hungry) limits.push({ k: 'noMeal' });
  return { ...finish(stops, { ...req, start: hhmm(start), end: stops.at(-1).leave, budget, people }, { limits, pool: pool.length, guide }), theme: r.theme, met: r.met, occasion: r.key, sunset: hhmm(r.sunset) };
}

// What the person must know about this plan, and nothing they needn't.
function finish(stops, req, { limits, recycled = 0, eaten = {}, pool = 0, guide = null }) {
  const cost = costOf(stops, req.people ?? 1, guide); const names = (f) => stops.filter(f).map((s) => s.item.title);
  const noHours = names((s) => s.open.state === 'unknown' && !s.open.air); const noPrice = names((s) => s.cost.amount == null);
  if (noHours.length) limits.push({ k: 'hours', names: noHours }); if (noPrice.length) limits.push({ k: 'prices', names: noPrice }); if (names((s) => s.open.state === 'closed').length) limits.push({ k: 'closed', names: names((s) => s.open.state === 'closed') });
  if (stops.some((s) => s.travel?.how === 'road')) limits.push({ k: 'transport' }); if (Object.values(eaten).includes('none')) limits.push({ k: 'noMeal' });
  if (stops.length && req.end - stops.at(-1).leave > 90) limits.push({ k: 'short', at: hhmm(stops.at(-1).leave) }); if (recycled) limits.push({ k: 'repeat', n: recycled }); if (cost.perPerson > req.budget) limits.push({ k: 'over', by: cost.perPerson - req.budget }); else if (cost.guide && cost.perPerson + cost.guide.low * cost.guide.meals > req.budget) limits.push({ k: 'tight' });
  return { stops, cost, limits, recycled, pool, typeCount: new Set(stops.map((s) => s.slot)).size };
}

// Stops that already exist (a refreshed page, a shared link, an outing being saved), given times.
export function layOut(items, req, { menus = null } = {}) {
  const start = min(req.start ?? STARTS.morning); let t = start; let prev = req.near ?? null; const dishes = new Set(); let spent = 0; let prof = profileFor(req); if (['everyday', 'night'].includes(prof?.key) && !req.at?.length) prof = null; // a link from before these had a shape of their own
  const stops = items.map((c, i) => {
    const m = metres(prev, posOf(c)); const trip = i ? travel(m, winding(items[i - 1]) || winding(c)) : null; const arrive = Math.max(t + (i ? trip?.mins ?? 20 : 0), req.at?.length === items.length ? req.at[i] : 0); const stay = req.stay?.length === items.length ? req.stay[i] : Math.round((DWELL[c.category] ?? 60) * (prof && !['restaurant', 'cafe'].includes(c.category) ? prof.linger : 1) / 5) * 5; const when = atMin(req.date, arrive); // `at`: a stop that waits for its hour (lunch, the sunset)
    const menu = menus?.get(c.id); const meal = menu && MEAL_CATEGORIES.includes(c.category) ? composeMeal(menu, seeded(`${c.id}${req.date}`), { max: (req.budget ?? Infinity) - spent, avoid: dishes }) : null; const cost = meal ? { kind: 'menu', amount: meal.total } : priceOf(c); if (meal) dishes.add(dishKey(meal.items[0]?.name)); spent += cost.amount ?? 0;
    t = arrive + stay; prev = posOf(c) ?? prev; return { item: c, slot: c.category === 'restaurant' ? 'meal' : c.category === 'cafe' ? 'cafe' : 'do', arrive, leave: t, travel: trip, distanceM: m, open: openThen(c, when, Math.min(stay, 45)), cost, meal, reasons: prof ? [] : suits(c, partOf(when), { dark: isDark(when) }).reasons, why: prof ? worth(c, prof)?.why ?? [] : undefined };
  });
  const plan = finish(stops, { ...req, end: start, people: req.people ?? 1, budget: req.budget ?? Infinity }, { limits: [], guide: mealGuide(menus) }); if (!prof) return plan;
  // The same parts of the day as when it was made (see lib/occasion/compose): read back from the hours.
  const sun = sunsetMins(atMin(req.date, 720), sunAt(req)); let main = false;
  stops.forEach((s) => { const has = traitsOf(s.item).has; s.role = s.slot === 'meal' ? 'meal' : s.slot === 'cafe' && !(s.arrive > sun && (has.view || has.show || stops.some((x) => x.slot === 'meal' && x.arrive > 18 * 60 && x.arrive < s.arrive))) ? 'pause' : s.arrive > sun + 90 && stops.some((x) => x.slot === 'meal' && x.arrive < s.arrive) ? 'after' : prof.golden && s.arrive >= sun - 75 && s.arrive <= sun && (has.view || has.sea) ? 'golden' : main ? 'second' : ((main = true), 'heart'); });
  const bare = stops.filter((s) => s.slot !== 'do' && !s.why.length).map((s) => s.item.title);
  const meals = (l) => l.filter((x) => x.role === 'meal').length; const hungry = req.hours && meals(shapeOf(prof, start, start + req.hours * 60, req.date, sunAt(req))) > meals(stops); // said when it was made, and still true
  return { ...plan, limits: [...(bare.length ? [{ k: 'mood', names: bare }] : []), ...(hungry ? [{ k: 'noMeal' }] : []), ...plan.limits], occasion: prof.key, sunset: hhmm(sun) };
}
