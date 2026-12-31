// From a wish (lib/search/understand.js) to places, with the reasons. Pure.
//
// The rules it keeps:
//   - a place is offered for what a fact says it is: its category, words in its own name, a dish on
//     a menu we hold, or something its own site states. Never because it is popular;
//   - a wish that can be checked is a condition (area, open then, budget). One that can't be checked
//     for a place is said on that place ("hours not confirmed"), and counted;
//   - when nothing meets every condition, conditions are let go one at a time, and which one is told;
//   - a well-rated place needs people behind the rating (lib/architect/select qualityScore).
import { cityAt } from '../places/cities';
import { haversineM } from '../geo';
import { openAt, partOf, suits, isDark, nightKind, sunsetMins, GAMES } from '../time/dayParts';
import { chainKey, eligible, qualityScore } from '../architect/select';
import { atMin, travel, priceOf, seeded } from '../architect/day';
import { composeMeal, MEAL_CATEGORIES } from '../architect/meal';
import { DWELL } from '../moment/moment';
import { nearestStation } from '../travel/stations';
import { AREAS, SPOTS } from './areaList';
import { WANTS, fold } from './understand';

const WOMEN = /femmes?\b|\bwomen\b|\bfemales?\b|\blad(?:y|ies)\b|نساء|سيدات/i;
const HOME = { DZ: { lat: 36.7538, lng: 3.0588 } };
export const AREA_M = 1200; export const NEAR_M = 3000; const WIDER_M = 3000;
const ADULT = /chicha|shisha|hookah|\blounge\b|\bbar\b|\bpub\b|\bclub\b/i;
const posOf = (v) => (v?.latitude != null && v?.longitude != null ? { lat: v.latitude, lng: v.longitude } : null);
const minOf = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); const dayText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// An office, a federation or a stadium is not an outing, whatever its category. A mosque or a church is a
// sight to visit; it is not offered as a walk, a view for two, or a way to spend an evening.
const OFFICE = / (?:committee|comite|federation|ligue|association|assoc|direction|ministere|stade|stadium|headquarters|siege|omnisports?|films|production|multi sports|complexe sportif|مركب رياضي|ملعب|اتحاديه|قاعه متعدده) /; const PRAYER = / (?:mosque|mosquee|masjid|djamaa|djemaa|djama|zaouia|church|eglise|basilique|cathedral|cathedrale|synagogue|مسجد|جامع|زاويه|كنيسه) /; const NATURE = / (?:foret|forest|mont|mount|reserve|lac|lake|djebel|jebel|falaise|sentier|trail|غابه|جبل|بحيره) /;

const proofs = new WeakMap(); // a place's facts don't change while the pool is held
const chains = new WeakMap(); const chainOf = (v) => { let c = chains.get(v); if (c == null) { c = chainKey(v.title); chains.set(v, c); } return c; };
const names = new WeakMap(); const nameOf = (v) => { let n = names.get(v); if (!n) { n = fold(v.title ?? v.name); names.set(v, n); } return n; };
// Does this place answer the wish, and what says so? null = nothing does.
export function evidence(v, want, menus = null) {
  let known = proofs.get(v); if (!known || known.menus !== menus) { known = { menus, by: {} }; proofs.set(v, known); }
  return want in known.by ? known.by[want] : (known.by[want] = prove(v, want, menus));
}
function prove(v, want, menus) {
  const w = WANTS[want]; if (!w) return null; const n = nameOf(v);
  if (w.moment?.some((k) => v.moments?.[k] || v.moments?.kind === k)) return { from: 'source', strength: 1.2 };
  if (want === 'breakfast' && v.moments?.breakfast) return { from: 'source', strength: 1.2 };
  if (!w.cats.includes(v.category)) return null; if (['fun', 'kids', 'games', 'adventure'].includes(want) && OFFICE.test(n)) return null; if (['walk', 'view', 'park', 'fun'].includes(want) && PRAYER.test(n)) return null;
  if (want === 'hike') return NATURE.test(n) ? { from: 'name', strength: 1.15 } : w.name?.test(n) ? { from: 'name', strength: 0.55 } : null;
  if (!w.name) { if (want === 'night' && (!nightKind(v) || nightKind(v).kind === 'cinema')) return null; if (want === 'fun' && GAMES.test(v.title)) return { from: 'category', strength: 0.5 }; if (want === 'fun' && v.category === 'outdoor' && !/parc|park|loisir|حديقه/.test(n)) return { from: 'category', strength: 0.55 }; return want === 'breakfast' && v.category !== 'cafe' ? null : { from: 'category', strength: 1 }; }
  if (w.name.test(n)) return { from: 'name', strength: 1.1 };
  if (w.dish) { const m = menus?.get(v.id); const hit = m?.find((d) => w.dish.test(fold(d?.name)) || w.dish.test(fold(d?.section))); if (hit) return { from: 'menu', strength: 1.15 }; }
  if (v.description && w.name.test(fold(v.description))) return { from: 'words', strength: 0.95 };
  return w.wide ? { from: 'category', strength: 0.35 } : null; // "monument" may also mean any sight
}

// When the wish is for: its own day and hour, else now. A meal without an hour is that meal's hour.
export function momentOf(u, now) {
  const meal = { morning: '09:30', midday: '13:00', evening: '20:00' }[u.meal]; const start = u.start ?? (u.date || meal ? meal ?? null : null);
  if (!u.date && !start) return { at: now, asked: false }; const today = dayText(now); let date = u.date ?? today; const m = start ? minOf(start) : 12 * 60 + 30; const nowM = now.getHours() * 60 + now.getMinutes();
  if (date === today && m < nowM - 30) { if (u.date || (u.part && partOf(now) === partOf(atMin(date, m)))) return { at: now, asked: true }; if (!u.date) date = dayText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)); } // "breakfast" asked at night is tomorrow's
  return { at: atMin(date, m), asked: true, hourGiven: !!start };
}

// A mood moves places up or down. It leans on the kind of place, its name and what its own site states;
// it is never shown as a fact about the place (see `wish.moodNote`).
const QUICK = /street ?food|fast ?food|snack|tacos|pizz|burger|chawarma|kebab|sandwich|grillade|fried|chicken|kfc|بيتزا|شوارما/; const FINE = /palace|royal|gourmet|gastro|prestige|lounge|maison|villa|\bdar\b|signature|premium/;
const has = (v, w) => (evidence(v, w)?.strength ?? 0) > 0.5;
const MOOD = {
  romantic: (v, n) => (has(v, 'view') || has(v, 'rooftop') ? 0.7 : 0) + (FINE.test(n) ? 0.25 : 0) + (v.moments?.romantic ? 0.8 : 0) - (QUICK.test(n) ? 0.9 : 0) - (GAMES.test(v.title) ? 0.3 : 0),
  beautiful: (v, n) => (has(v, 'view') || has(v, 'rooftop') ? 0.8 : 0) + (has(v, 'park') || has(v, 'beach') ? 0.4 : 0) + (v.category === 'culture' && has(v, 'monument') ? 0.35 : 0) - (QUICK.test(n) ? 0.7 : 0),
  chic: (v, n) => (GAMES.test(v.title) || has(v, 'kids') ? -0.9 : 0) + (FINE.test(n) ? 0.6 : 0) + (has(v, 'rooftop') ? 0.4 : 0) + (v.rating >= 4.5 && v.reviewCount >= 40 ? 0.25 : 0) - (QUICK.test(n) ? 1.1 : 0),
  unusual: (v) => (v.rating >= 4.5 && v.reviewCount >= 10 && v.reviewCount <= 200 ? 0.6 : 0) + (has(v, 'adventure') || has(v, 'gallery') ? 0.4 : 0) - (GAMES.test(v.title) ? 1.2 : 0) - (v.reviewCount > 800 ? 0.9 : 0) - (['restaurant', 'cafe'].includes(v.category) ? 0.2 : 0),
  social: (v) => (has(v, 'games') || has(v, 'bowling') ? 0.7 : 0) + (v.category === 'cafe' ? 0.25 : 0) + (v.category === 'nightlife' ? 0.3 : 0) - (v.category === 'wellness' ? 0.6 : 0),
  quiet: (v, n) => (has(v, 'park') || has(v, 'library') || v.category === 'culture' ? 0.4 : 0) - (GAMES.test(v.title) || v.category === 'nightlife' ? 1.2 : 0) - (QUICK.test(n) ? 0.6 : 0),
  lively: (v) => (has(v, 'games') || v.category === 'nightlife' ? 0.6 : 0),
};
const moodOf = (v, moods) => (moods?.length ? moods.reduce((a, m) => a + (MOOD[m]?.(v, nameOf(v)) ?? 0), 0) : 0);
const OPEN_AIR = ['park', 'beach', 'walk', 'hike', 'zoo', 'view'];

const afterDark = (v, open, when) => isDark(when) && ['culture', 'tourism'].includes(v.category) && open.state === 'open' && open.closesInMins == null && !v.moments?.lit;
// What it costs someone: a whole meal from its menu when we hold one. A "from" price is the cheapest
// line of a menu (a coffee), so it can rule a place out but never says that it fits.
function costOf(v, menus) {
  const known = proofs.get(v)?.by ?? {}; if (known.$cost !== undefined) return known.$cost; const menu = MEAL_CATEGORIES.includes(v.category) ? menus?.get(v.id) : null; const meal = menu ? composeMeal(menu, seeded(`${v.id}`), {}) : null;
  const p = priceOf(v); return (known.$cost = meal?.total ? { kind: 'meal', amount: meal.total } : p.kind === 'free' ? p : { kind: (p.from ?? p.amount) != null ? 'from' : 'unknown', amount: null, from: p.from ?? p.amount ?? null });
}
function judge(v, u, ctx, wants) {
  const ev = wants.map((w) => evidence(v, w, ctx.menus)); if (ev.some((e) => !e)) return null;
  if (u.avoid.some((w) => { const e = evidence(v, w, ctx.menus); return e && e.strength > 0.5; })) return null;
  const stay = wants.some((w) => WANTS[w].slot === 'sleep'); if (!stay && ['hotel', 'travel', 'other'].includes(v.category)) return null;
  const quoi = wants.flatMap((w) => WANTS[w].cats); if (!stay && !eligible([v], { vibe: quoi.includes('sports') ? 'outdoors' : null }).length) return null;
  if (u.who === 'family' && (v.category === 'nightlife' || (ADULT.test(v.title) && !/\bclub\b/i.test(v.title)))) return null;
  if (u.who === 'family' && wants.includes('fun') && v.category === 'entertainment' && /escape|laser|paint ?ball|billard/i.test(v.title) && !u.people) return null;
  // Rain, heat: nothing in the open unless they asked for it. Fresh air: "something fun" is outside.
  if (u.setting === 'indoor' && v.category === 'outdoor' && !wants.some((w) => OPEN_AIR.includes(w))) return null; if (u.setting === 'outdoor' && wants.length === 1 && ['fun', 'kids'].includes(wants[0]) && !['outdoor', 'tourism'].includes(v.category) && !has(v, 'park')) return null;
  const words = u.rest.length ? u.rest.filter((r) => nameOf(v).includes(r) || fold(v.address).includes(r)).length : 0;
  const p = posOf(v); let far = null;
  if (ctx.centre) { far = haversineM(ctx.centre, p); if (ctx.alt && far != null) far = Math.min(far, haversineM(ctx.alt, p)); if (far == null || far > ctx.radius) return null; }
  else if (u.place && !ctx.anywhere && !fold(v.address).includes(` ${u.place} `) && !nameOf(v).includes(` ${u.place} `)) return null;
  if (ctx.not && haversineM(ctx.not, p) <= AREA_M) return null;
  // Nobody who asked for "an escape game" means the one in Oran, 340 km away, however the row names its city.
  if (!ctx.centre && !u.place && !u.city && !words) { const home = ctx.coords ?? HOME[ctx.market ?? 'DZ']; if (home && haversineM(home, p) > 60_000) return null; }
  if (ctx.coords && far == null) far = haversineM(ctx.coords, p);
  const need = Math.min(45, DWELL[v.category] ?? 45); const open = stay ? { state: 'unknown', skip: true } : openAt(v, ctx.at, need); const mustOpen = (u.open || ctx.asked) && !ctx.anyHours;
  if (!stay && open.state === 'closed' && (mustOpen || u.open)) return null; if (u.open && !ctx.asked && open.state !== 'open' && !ctx.anyHours) return null;
  // "Open 24 hours" on a museum or a mosque is a map's default, not an evening opening.
  if (!stay && afterDark(v, open, ctx.at) && (ctx.asked || u.open) && !ctx.anyHours) return null;
  const price = costOf(v, ctx.menus); if (u.budget != null && price.from > u.budget) return null; if (u.free && price.kind !== 'free' && !(ctx.anyPrice && price.kind === 'unknown')) return null; const stop = u.transport === 'transit' ? nearestStation(v) : null; if (u.transport === 'transit' && !stop && !ctx.anyStop) return null; if (u.budget != null && price.amount != null && price.amount > u.budget) return null;
  // Suiting the hour counts only when an hour was asked for or it is for now; daylight is a fact.
  const s = suits(v, partOf(ctx.at), { dark: isDark(ctx.at) }); const timed = ctx.asked && ctx.hourGiven !== false; if (timed && !stay && ['outdoor', 'tourism'].includes(v.category) && isDark(ctx.at) && !v.moments?.lit && !ctx.anyHours) return null;
  let score = qualityScore(v) * 3 * ev.reduce((a, e) => a * e.strength, 1) + words * 1.5; if (timed) score += Math.min(1, s.score) * 0.5;
  if (!stay && !mustOpen && !u.open && !ctx.asked) score += open.state === 'open' ? 0.4 : open.state === 'closed' ? -0.6 : 0; // no hour asked: closed right now is still worth knowing about, lower down
  if (!stay && (mustOpen || u.open)) score += open.state === 'open' ? 0.9 : -0.35;
  if (far != null) score -= ctx.centre ? far / (ctx.radius * 2.5) : Math.min(1.6, far / 6000);
  if ((u.budget != null || u.cheap) && price.amount != null) score += 0.3; if (u.who === 'date' && (evidence(v, 'view') || evidence(v, 'rooftop'))) score += 0.4; if (u.who === 'family' && evidence(v, 'kids')) score += 0.5; if (u.occasion === 'visitors' && ['culture', 'tourism'].includes(v.category)) score += 0.5;
  score += moodOf(v, u.moods); if (u.unknown?.includes('women')) score += WOMEN.test(v.title) && !/hommes/i.test(v.title) ? 4 : 0; // the place says so in its own name
  if (ctx.taste) score += ctx.taste(v) * 0.3;
  return { item: v, score: stop ? score + 0.4 - stop.distM / 2000 : score, distM: far, open, price, stop, why: ev.map((e, i) => ({ want: wants[i], from: e.from })), words };
}

const LETGO = ['price', 'transit', 'area', 'hours', 'both', 'extra'];
const local = (pool, u) => (u.city ? pool.filter((v) => cityAt(v.latitude, v.longitude)?.key === u.city) : pool); // they named another city: only what is there
export function recommend(all, u, { now, coords: here = null, menus = null, market = 'DZ', limit = 24, taste = null, wants: only = null } = {}) {
  const pool = local(all, u); const coords = u.city ? null : here; const wants = only ?? u.one ?? u.wants; const find = (k) => (k ? (AREAS[market] ?? []).find((a) => a.key === k) : null); const spot = u.place && !u.area ? (SPOTS[market] ?? []).find((x) => x.key === u.place) : null; const area = find(u.area); const second = find(u.altArea); const from = area ?? spot; const m = momentOf(u, now); const base = { menus, coords, at: m.at, not: u.notArea ? (AREAS[market] ?? []).find((a) => a.key === u.notArea) : null, asked: m.asked || u.open, hourGiven: m.hourGiven, taste };
  const place = from ? { centre: { lat: from.lat, lng: from.lng }, radius: spot?.r ?? AREA_M, alt: second ? { lat: second.lat, lng: second.lng } : null } : u.near && coords ? { centre: coords, radius: NEAR_M } : {};
  // A wish with no kind of place ("somewhere in Hydra on Sunday") is things to do and places to eat.
  const lean = wants.length || u.dated ? null : kindsFor(u); const kinds = wants.length ? [wants] : u.dated ? [] : lean ? lean.ks.map((w) => [w]) : (u.setting === 'indoor' ? ['food', 'coffee', 'museum', 'fun'] : u.setting === 'outdoor' ? ['park', 'beach', 'view', 'monument'] : ['food', 'coffee', 'monument', 'park', 'fun']).filter((w) => !u.avoid.includes(w)).map((w) => [w]);
  const run = (ctx, ks = kinds) => { const best = new Map(); for (const k of ks) for (const v of pool) { const j = judge(v, u, { ...base, ...ctx }, k); if (j && lean) j.score += Math.min(1.6, lean.w[k[0]] ?? 0.4) * 0.6; if (j && (!best.has(v.id) || best.get(v.id).score < j.score)) best.set(v.id, j); } return [...best.values()].sort((a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id))); };
  const relaxed = []; const enough = 1; let got = run(place);
  for (const step of LETGO) {
    if (got.length >= enough || !kinds.length) break;
    // Free entry nobody has confirmed, a place no stop is near: shown, and said.
    if (step === 'price' && u.free) { got = run({ ...place, anyPrice: true }); if (got.length) relaxed.push('price'); }
    if (step === 'transit' && u.transport === 'transit') { got = run({ ...place, anyStop: true, anyPrice: u.free }); if (got.length) relaxed.push('transit'); }
    if (step === 'area' && place.centre) { got = run({ ...place, radius: Math.max(WIDER_M, (place.radius ?? 0) * 2) }); if (got.length) relaxed.push('wider'); else { got = run({ coords: coords ?? place.centre, anywhere: true }); if (got.length) relaxed.push('area'); } } else if (step === 'area' && u.place) { got = run({ anywhere: true }); if (got.length) relaxed.push('area'); }
    if (step === 'hours' && (base.asked || u.open) && !u.open) { got = run({ ...place, anyHours: true }); if (got.length) relaxed.push('hours'); }
    if (step === 'both' && (base.asked || u.open) && !u.open && (place.centre || u.place)) { got = run({ coords: coords ?? place.centre, anywhere: true, anyHours: true }); if (got.length) relaxed.push('area', 'hours'); }
    if (step === 'extra' && wants.length > 1) { for (const where of place.centre ? [place, { ...place, radius: Math.max(WIDER_M, (place.radius ?? 0) * 2) }] : [place]) { for (const w of wants) { got = run(where, [[w]]); if (got.length) { relaxed.push(...(where === place ? ['extra'] : ['wider', 'extra'])); break; } } if (got.length) break; } }
  }
  // One branch of a chain is enough, and one kind should not fill a mixed list.
  const seen = new Set(); const n = {}; const cap = kinds.length > 1 ? Math.ceil(limit / 4) : limit; const items = got.filter((x) => { const c = chainOf(x.item); if (seen.has(c)) return false; if ((n[x.item.category] ?? 0) >= cap && kinds.length > 1) return false; seen.add(c); n[x.item.category] = (n[x.item.category] ?? 0) + 1; return true; });
  const shown = items.slice(0, limit); const no = shown.filter((x) => x.open.state === 'unknown' && !x.open.skip).length;
  return { items: shown, total: items.length, relaxed, at: m.at, asked: m.asked, area, noHours: base.asked ? no : 0, noPrice: u.budget != null || u.cheap || u.free ? shown.filter((x) => x.price.amount == null).length : 0, needsPlace: u.near && !coords };
}

// "Dinner, then a view": one place for each thing asked, in the order asked, each reachable and not
// known to be closed when they would get there. Looks at the best few starts and keeps the best whole.
// Asked in the evening for something that needs daylight or a lunch that has gone: tomorrow, and `moved` says so.
export function combine(pool, u, o = {}) {
  if (u.steps.length < 2) return null; const late = !u.date && !u.start && !u.part && !u.open && o.now.getHours() >= 21; // nobody said tonight, and tonight is over
  const p = late ? { stops: [] } : compose(pool, u, o); if (p.stops.length || p.missing?.length || u.start) return p; const { now } = o; if (u.date && u.date !== dayText(now)) return p;
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); const q = compose(pool, { ...u, date: dayText(next) }, o); return q.stops.length ? { ...q, moved: true } : p;
}
function stepList(pool, u, w, { now, coords = null, menus = null, market = 'DZ', taste = null, cache = null }) {
  const k = w.join('+'); if (cache?.has(k)) return cache.get(k);
  const r = recommend(pool, { ...u, start: null, part: null, meal: null, date: null, open: false, steps: [], one: null, near: u.near }, { now, coords, menus, market, limit: 140, taste, wants: w }); const l = { items: r.items, relaxed: r.relaxed }; cache?.set(k, l); return l;
}
function compose(pool, u, { now, coords = null, menus = null, market = 'DZ', taste = null, slack = 0, cache = null } = {}) {
  const reach = u.transport === 'foot' || u.unknown?.includes('steps') ? 1600 : u.transport === 'transit' ? 5000 : 9000;
  const m = momentOf(u, now); const hour = m.at.getHours() * 60 + m.at.getMinutes(); const firstMeal = { lunch: 12 * 60 + 30, dinner: 19 * 60 + 30, breakfast: 9 * 60 }[u.steps[0][0]];
  // What comes before a meal is timed so that the meal falls at mealtime: a museum, then lunch.
  const mi = u.steps.findIndex((x, i) => i && ['lunch', 'dinner'].includes(x[0])); const lead = mi > 0 ? (u.steps[mi][0] === 'lunch' ? 12 * 60 + 45 : 20 * 60) - u.steps.slice(0, mi).reduce((a, x) => a + (DWELL[WANTS[x[0]].cats[0]] ?? 60) + 20, 0) : null;
  const nowish = !m.asked; let start = u.start ? hour : firstMeal ?? (lead ? Math.round(lead / 15) * 15 : nowish ? Math.ceil((hour + 20) / 15) * 15 : 14 * 60); let date = dayText(m.at); let moved = false; const nowM = now.getHours() * 60 + now.getMinutes(); if (date === dayText(now) && start < nowM) { const mealAt = firstMeal ?? (lead ? start : null); const gone = mealAt != null && nowM > mealAt + (firstMeal != null ? 90 : 30); if (gone && (u.date || u.start)) return { stops: [], missing: [], date }; if (gone) { date = dayText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)); moved = true; } else start = Math.ceil((nowM + 20) / 15) * 15; } if (start >= 1440) { start -= 1440; date = dayText(new Date(m.at.getFullYear(), m.at.getMonth(), m.at.getDate() + 1)); }
  const MEAL = { lunch: [11 * 60 + 45, 14 * 60 + 30], dinner: [19 * 60, 22 * 60 + 30] };
  const lists = u.steps.map((w) => stepList(pool, u, w, { now, coords, menus, market, taste, cache })); if (lists.some((l) => !l.items.length)) return { stops: [], missing: u.steps.filter((_, i) => !lists[i].items.length).map((w) => w[0]) };
  // A sunset is not moved to suit us: the outing leaves so that the viewpoint is reached half an hour before.
  const vi = u.sunset && !u.start ? u.steps.findIndex(([w]) => ['view', 'beach', 'rooftop', 'walk', 'park'].includes(w) && (w === 'view' || !u.steps.some(([x]) => x === 'view'))) : -1;
  if (vi >= 0) { const at = sunsetMins(atMin(date, 720)) - 35 - u.steps.slice(0, vi).reduce((a, x) => a + (DWELL[WANTS[x[0]].cats[0]] ?? 60) + 20, 0); if (at > 8 * 60 && (date !== dayText(now) || at > nowM)) start = Math.round(at / 5) * 5; }
  let best = null;
  for (const first of lists[0].items.slice(0, cache ? 12 : 24)) for (let begin = start, go = 0; go < 3; go += 1) {
    let wait = 0; const stops = []; let t = begin; let pos = null; let sum = 0; let spent = 0; const used = new Set(); let ok = true;
    for (let i = 0; i < lists.length && ok; i += 1) {
      const win = MEAL[u.steps[i][0]]; let pick = null;
      for (const x of i ? lists[i].items : [first]) {
        if (pick && x.score + 0.8 <= pick.sc) break; /* best first: nothing further down can win */ const p = posOf(x.item); if (used.has(chainOf(x.item)) || !p) continue; const d = pos ? haversineM(pos, p) : null; if (d != null && d > reach) continue; if (pick && x.score + 0.8 - (d ?? 0) / 2500 <= pick.sc) continue; const trip = d == null ? null : travel(d); let arrive = t + (trip?.mins ?? 0); if (win && arrive < win[0] - 20) { if (i && win[0] - arrive <= slack) arrive = win[0]; else wait = Math.min(150, win[0] - arrive); }
        const stay = DWELL[x.item.category] ?? 60; const o = openAt(x.item, atMin(date, arrive), Math.min(stay, 45)); if (o.state === 'closed' || afterDark(x.item, o, atMin(date, arrive))) continue; const dark = isDark(atMin(date, arrive)); const w = u.steps[i][0];
        if (dark && ['outdoor', 'tourism', 'culture'].includes(x.item.category) && !x.item.moments?.lit && o.state !== 'open') continue; if (dark && ['outdoor'].includes(x.item.category) && w !== 'view' && !x.item.moments?.lit) continue; if (x.price.amount != null && u.budget != null && spent + x.price.amount > u.budget) continue;
        const again = cache && stops.length && stops.at(-1).item.category === x.item.category ? 1 : 0; const sc = x.score - again + (o.state === 'open' ? 0.8 : o.air ? 0.5 : -0.3) - (d ?? 0) / 2500; if (!pick || sc > pick.sc) pick = { x, sc, arrive, stay, o, d, trip };
      }
      if (cache && i && (wait || !pick)) { wait = 0; continue; } /* our own idea, not their list: the step is simply left out */ if (wait && i) { ok = false; break; } if (!pick) { ok = false; break; } stops.push({ item: pick.x.item, want: u.steps[i][0], arrive: pick.arrive, leave: pick.arrive + pick.stay, open: pick.o, distM: pick.d, travel: pick.trip, why: pick.x.why }); used.add(chainOf(pick.x.item)); sum += pick.sc; spent += pick.x.price.amount ?? 0; t = pick.arrive + pick.stay; pos = posOf(pick.x.item);
    }
    if (wait && !ok && go < 2) { begin += Math.ceil(wait / 5) * 5; continue; } // too early for the meal: the whole outing leaves later
    if (ok && cache && stops.length < 2) break; if (ok && (!best || sum > best.sum)) best = { stops, sum }; break;
  }
  const relaxed = [...new Set(lists.flatMap((l) => l.relaxed))]; return best ? { value: best.sum / best.stops.length, stops: best.stops, moved, date, start: best.stops[0].arrive, relaxed, at: atMin(date, best.stops[0].arrive) } : { stops: [], missing: [], date };
}
// "A full day with friends", "a beautiful romantic date": an intention, not a list of places. What fits
// the people, the mood, the weather and the hours is weighed, several orders are tried against the real
// places and their hours, and the one that holds together best is kept. Nothing here names a place.
const LIKE = { view: 1, walk: 0.8, park: 0.7, monument: 0.8, museum: 0.6, coffee: 0.5, sweet: 0.5, fun: 0.6, games: 0.5, adventure: 0.35, beach: 0.3, rooftop: 0.4, library: 0.1, gallery: 0.3, kids: 0, zoo: 0, spa: 0, market: 0.1, night: 0.2, live: 0.2 };
const LEAN = {
  date: { monument: -0.3, view: 1, walk: 0.5, rooftop: 0.6, sweet: 0.3, gallery: 0.3 }, friends: { games: 1, fun: 0.8, adventure: 0.5, night: 0.4, walk: -0.3, museum: -0.2, monument: -0.3 }, family: { kids: 1.6, zoo: 1, park: 0.8, sweet: 0.3, night: -9, live: -9, games: -0.2 }, solo: { library: 0.7, coffee: 0.5, museum: 0.6, walk: 0.4 },
  visitors: { monument: 1.2, museum: 0.7, view: 0.5, market: 0.5 }, birthday: { sweet: 1.1, fun: 0.7, games: 0.5, monument: -9, museum: -0.5, walk: -0.6 }, celebration: { rooftop: 0.8, sweet: 0.7, live: 0.5, monument: -0.6 },
  romantic: { view: 0.6, rooftop: 0.6 }, beautiful: { view: 1, rooftop: 0.5, park: 0.5, beach: 0.4 }, chic: { rooftop: 0.7, spa: 0.6, gallery: 0.4 }, unusual: { adventure: 0.8, gallery: 0.6, museum: 0.3, view: -0.2 }, social: { games: 1, fun: 0.6, coffee: 0.4, monument: -9, museum: -0.4, view: -0.4 }, quiet: { park: 0.7, library: 0.6, museum: 0.5, games: -9, night: -9, live: -9 }, lively: { games: 0.7, night: 0.6, live: 0.6 },
  indoor: { view: -9, walk: -9, park: -9, beach: -9, monument: -1, zoo: -9, adventure: -0.5, museum: 0.6, games: 0.4, library: 0.4 }, outdoor: { park: 1, walk: 0.8, beach: 0.8, view: 0.6, museum: -1, games: -1, library: -2 },
};
const leaning = (u) => { const w = { ...LIKE }; for (const k of [u.who, u.occasion, u.setting, ...u.moods]) for (const [x, n] of Object.entries(LEAN[k] ?? {})) w[x] = (w[x] ?? 0) + n; u.avoid.forEach((x) => { delete w[x]; }); return w; };
// Which kinds to list when none was named: what suits the people, the reason and the mood, and food.
function kindsFor(u) { if (!(u.who || u.occasion || u.moods?.length)) return null; const w = leaning(u); const top = Object.keys(w).filter((k) => w[k] > 0.45).sort((a, b) => w[b] - w[a]).slice(0, 6); return { w, ks: [...top, ...(u.avoid.includes('food') ? [] : ['food'])] }; }
const DAYLIGHT = ['walk', 'park', 'beach', 'monument', 'museum', 'zoo', 'adventure', 'kids', 'market', 'library', 'gallery']; const LATE = ['night', 'live', 'rooftop', 'view', 'sweet', 'coffee', 'games', 'fun'];
export const wantsPlan = (u) => !!u && !u.dated && u.steps.length < 2 && !u.wants.some((w) => WANTS[w].slot === 'sleep') && (u.planned || (!u.wants.length && u.concepts >= 2 && !!(u.moods.length || u.who || u.occasion || u.hours || u.setting || u.budget != null)) || (u.wants.length === 1 && ['adventure', 'fun'].includes(u.wants[0]) && u.concepts >= 3));
export function planFor(all, u, o = {}) {
  const pool = local(all, u);
  if (u.steps.length >= 2) return combine(pool, u, o); if (!wantsPlan(u)) return null; const { now } = o;
  const nowM = now.getHours() * 60 + now.getMinutes(); const today = dayText(now); let date = u.date ?? today; const whole = (u.hours ?? 0) >= 8 && !u.part;
  let start = u.start ? minOf(u.start) : whole || date !== today ? (whole ? 10 * 60 : u.who === 'date' && !u.part ? 16 * 60 : 14 * 60 + 30) : Math.ceil((nowM + 20) / 15) * 15; let moved = false;
  if (date === today && start < nowM) { if (!u.date && (!u.part || start < nowM - 90)) { date = dayText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)); moved = true; } else start = Math.ceil((nowM + 20) / 15) * 15; }
  if (date === today && !u.date && !u.start && !u.part && start > 21 * 60) { date = dayText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)); start = u.who === 'date' ? 16 * 60 : 14 * 60 + 30; moved = true; } // nobody said tonight, and tonight is over
  if (start > 22 * 60) return null;
  const party = ['birthday', 'celebration'].includes(u.occasion); if (party && !u.start && !whole) start = Math.max(start, 17 * 60); const hours = Math.min(11, u.hours ?? (u.planned || party ? 6 : 4)); const end = Math.min(start + hours * 60, 23 * 60 + 45);
  const w = leaning(u); u.wants.forEach((x) => { w[x] = 9; });
  const ranked = Object.keys(w).filter((k) => w[k] > 0).sort((a, b) => w[b] - w[a]); const noFood = u.avoid.includes('food'); const cache = new Map(); let best = null; const some = (k) => stepList(pool, u, [k], { ...o, cache }).items.length > 0; // a kind this area doesn't have is not tried
  const meals = noFood ? [] : [['lunch', 12 * 60 + 30], ['dinner', 20 * 60]].filter(([, at]) => at >= start - 15 && at + 45 <= end && !(u.wants[0] === 'dinner' || u.wants[0] === 'lunch') && some(at < 900 ? 'lunch' : 'dinner'));
  for (let skip = 0; skip < 6; skip += 1) {
    const left = ranked.filter((k, i) => i !== skip - 1 || w[k] >= 9); const steps = []; let t = start;
    const fill = (until, most) => { let n = 0; while (n < most && until - t >= 60) { const dark = isDark(atMin(date, t + 30)); const i = left.findIndex((k) => ((dark ? LATE : [...DAYLIGHT, 'view', 'coffee', 'sweet', 'fun', 'games', 'spa', 'rooftop']).includes(k) || w[k] >= 9) && !(['night', 'live'].includes(k) && t < 20 * 60) && some(k)); if (i < 0) break; const k = left.splice(i, 1)[0]; if (k === 'games' || k === 'fun') ['games', 'fun'].forEach((x) => left.includes(x) && w[x] < 9 && left.splice(left.indexOf(x), 1)); steps.push([k]); t += (DWELL[WANTS[k].cats[0]] ?? 60) + 20; n += 1; } };
    for (const [m, at] of meals) { fill(at, Math.min(4, Math.max(1, Math.round((at - t) / 95)))); steps.push([m]); t = Math.max(t, at) + 80; } fill(end, meals.length ? (whole ? 1 : 2) : 3); if (steps.length < 2) continue;
    const p = compose(pool, { ...u, steps, wants: steps.map((x) => x[0]), one: null, date, start: hhmmOf(start) }, { ...o, slack: hours >= 6 ? 150 : 110, cache }); if (!p?.stops.length) continue; const last = p.stops.at(-1); if (last.arrive + Math.min(60, DWELL[last.item.category] ?? 60) > end + 30) continue;
    const kept = steps.filter(([k]) => p.stops.some((x) => x.want === k)); const spread = p.stops.reduce((a, x) => a + (x.distM ?? 0), 0) / 1000; const value = p.value + kept.reduce((a, [k]) => a + Math.min(2.5, w[k] ?? 1), 0) / kept.length * 0.8 - spread * 0.12 + Math.min(p.stops.length, 5) * 0.12 + p.stops.filter((x) => x.want === 'lunch' || x.want === 'dinner').length * 0.5; if (!best || value > best.score) best = { ...p, score: value, moved, idea: true, steps: kept };
  }
  return best;
}
const hhmmOf = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// Dated things that answer the wish: what is on, on that day, in that town. Never past, never moved.
export function datedFor(events, u, { bucket, now, inTown = () => true }) {
  if (!u.dated) return []; const day = u.date; return (events ?? []).filter((e) => bucket(e) && inTown(e) && !['cancelled', 'postponed'].includes(e.status) && (!u.dated.cats || u.dated.cats.includes(e.rawCategory ?? e.category)) && (!day || onDay(e, day, u.weekend)) && (u.budget == null || e.price == null || Number(e.price) <= u.budget) && (!u.free || Number(e.price) === 0 || e.tags?.includes?.('free'))).sort((a, b) => (Date.parse(a.startTime) < now) - (Date.parse(b.startTime) < now) || Date.parse(a.startTime) - Date.parse(b.startTime));
}
function onDay(e, day, weekend) { const h = (e.market === 'ZW' ? 2 : 1) * 3600e3; const a = new Date(Date.parse(e.startTime) + h).toISOString().slice(0, 10); const end = e.endTime ? new Date(Date.parse(e.endTime) + h - 1).toISOString().slice(0, 10) : a; const last = weekend ? new Date(Date.parse(`${day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) : day; return a <= last && end >= day; }
