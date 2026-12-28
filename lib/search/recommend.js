// From a wish (lib/search/understand.js) to places, with the reasons. Pure.
//
// The rules it keeps:
//   - a place is offered for what a fact says it is: its category, words in its own name, a dish on
//     a menu we hold, or something its own site states. Never because it is popular;
//   - a wish that can be checked is a condition (area, open then, budget). One that can't be checked
//     for a place is said on that place ("hours not confirmed"), and counted;
//   - when nothing meets every condition, conditions are let go one at a time, and which one is told;
//   - a well-rated place needs people behind the rating (lib/architect/select qualityScore).
import { haversineM } from '../geo';
import { openAt, partOf, suits, isDark, nightKind, GAMES } from '../time/dayParts';
import { chainKey, eligible, qualityScore } from '../architect/select';
import { atMin, travel, priceOf, seeded } from '../architect/day';
import { composeMeal, MEAL_CATEGORIES } from '../architect/meal';
import { DWELL } from '../moment/moment';
import { AREAS } from './areaList';
import { WANTS, fold } from './understand';

export const AREA_M = 1200; export const NEAR_M = 3000; const WIDER_M = 3000;
const ADULT = /chicha|shisha|hookah|\blounge\b|\bbar\b|\bpub\b|\bclub\b/i;
const posOf = (v) => (v?.latitude != null && v?.longitude != null ? { lat: v.latitude, lng: v.longitude } : null);
const minOf = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); const dayText = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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
  if (!w.cats.includes(v.category)) return null;
  if (!w.name) { if (want === 'night' && (!nightKind(v) || nightKind(v).kind === 'cinema')) return null; if (want === 'fun' && GAMES.test(v.title)) return { from: 'category', strength: 0.5 }; return want === 'breakfast' && v.category !== 'cafe' ? null : { from: 'category', strength: 1 }; }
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

const afterDark = (v, open, when) => isDark(when) && ['culture', 'tourism'].includes(v.category) && open.state === 'open' && open.closesInMins == null && !v.moments?.lit;
// What it costs someone: a whole meal from its menu when we hold one. A "from" price is the cheapest
// line of a menu (a coffee), so it can rule a place out but never says that it fits.
function costOf(v, menus) {
  const known = proofs.get(v)?.by ?? {}; if (known.$cost !== undefined) return known.$cost; const menu = MEAL_CATEGORIES.includes(v.category) ? menus?.get(v.id) : null; const meal = menu ? composeMeal(menu, seeded(`${v.id}`), {}) : null;
  const p = priceOf(v); return (known.$cost = meal?.total ? { kind: 'meal', amount: meal.total } : p.kind === 'free' ? p : { kind: p.amount != null ? 'from' : 'unknown', amount: null, from: p.amount ?? null });
}
function judge(v, u, ctx, wants) {
  const ev = wants.map((w) => evidence(v, w, ctx.menus)); if (ev.some((e) => !e)) return null;
  if (u.avoid.some((w) => { const e = evidence(v, w, ctx.menus); return e && e.strength > 0.5; })) return null;
  const stay = wants.some((w) => WANTS[w].slot === 'sleep'); if (!stay && ['hotel', 'travel', 'other'].includes(v.category)) return null;
  const quoi = wants.flatMap((w) => WANTS[w].cats); if (!stay && !eligible([v], { vibe: quoi.includes('sports') ? 'outdoors' : null }).length) return null;
  if (u.who === 'family' && (v.category === 'nightlife' || (ADULT.test(v.title) && !/\bclub\b/i.test(v.title)))) return null;
  const words = u.rest.length ? u.rest.filter((r) => nameOf(v).includes(r) || fold(v.address).includes(r)).length : 0;
  const p = posOf(v); let far = null;
  if (ctx.centre) { far = haversineM(ctx.centre, p); if (far == null || far > ctx.radius) return null; }
  else if (u.place && !ctx.anywhere && !fold(v.address).includes(` ${u.place} `) && !nameOf(v).includes(` ${u.place} `)) return null;
  if (ctx.not && haversineM(ctx.not, p) <= AREA_M) return null;
  if (ctx.coords && far == null) far = haversineM(ctx.coords, p);
  const need = Math.min(45, DWELL[v.category] ?? 45); const open = stay ? { state: 'unknown', skip: true } : openAt(v, ctx.at, need); const mustOpen = (u.open || ctx.asked) && !ctx.anyHours;
  if (!stay && open.state === 'closed' && (mustOpen || u.open)) return null; if (u.open && !ctx.asked && open.state !== 'open' && !ctx.anyHours) return null;
  // "Open 24 hours" on a museum or a mosque is a map's default, not an evening opening.
  if (!stay && afterDark(v, open, ctx.at) && (ctx.asked || u.open) && !ctx.anyHours) return null;
  const price = costOf(v, ctx.menus); if (u.budget != null && price.from > u.budget) return null; if (u.free && price.kind !== 'free') return null; if (u.budget != null && price.amount != null && price.amount > u.budget) return null;
  // Suiting the hour counts only when an hour was asked for or it is for now; daylight is a fact.
  const s = suits(v, partOf(ctx.at), { dark: isDark(ctx.at) }); const timed = ctx.asked && ctx.hourGiven !== false; if (timed && !stay && ['outdoor', 'tourism'].includes(v.category) && isDark(ctx.at) && !v.moments?.lit && !ctx.anyHours) return null;
  let score = qualityScore(v) * 3 * ev.reduce((a, e) => a * e.strength, 1) + words * 1.5; if (timed) score += Math.min(1, s.score) * 0.5;
  if (!stay && !mustOpen && !u.open && !ctx.asked) score += open.state === 'open' ? 0.4 : open.state === 'closed' ? -0.6 : 0; // no hour asked: closed right now is still worth knowing about, lower down
  if (!stay && (mustOpen || u.open)) score += open.state === 'open' ? 0.9 : -0.35;
  if (far != null) score -= ctx.centre ? far / (ctx.radius * 2.5) : Math.min(1.6, far / 6000);
  if ((u.budget != null || u.cheap) && price.amount != null) score += 0.3; if (u.who === 'date' && (evidence(v, 'view') || evidence(v, 'rooftop'))) score += 0.4; if (u.who === 'family' && evidence(v, 'kids')) score += 0.5; if (u.occasion === 'visitors' && ['culture', 'tourism'].includes(v.category)) score += 0.5;
  if (ctx.taste) score += ctx.taste(v) * 0.3;
  return { item: v, score, distM: far, open, price, why: ev.map((e, i) => ({ want: wants[i], from: e.from })), words };
}

const LETGO = ['area', 'hours', 'both', 'extra'];
export function recommend(pool, u, { now, coords = null, menus = null, market = 'DZ', limit = 24, taste = null, wants: only = null } = {}) {
  const wants = only ?? u.one ?? u.wants; const area = u.area ? (AREAS[market] ?? []).find((a) => a.key === u.area) : null; const m = momentOf(u, now); const base = { menus, coords, at: m.at, not: u.notArea ? (AREAS[market] ?? []).find((a) => a.key === u.notArea) : null, asked: m.asked || u.open, hourGiven: m.hourGiven, taste };
  const place = area ? { centre: { lat: area.lat, lng: area.lng }, radius: AREA_M } : u.near && coords ? { centre: coords, radius: NEAR_M } : {};
  // A wish with no kind of place ("somewhere in Hydra on Sunday") is things to do and places to eat.
  const kinds = wants.length ? [wants] : u.dated ? [] : ['food', 'coffee', 'monument', 'park', 'fun'].map((w) => [w]);
  const run = (ctx, ks = kinds) => { const best = new Map(); for (const k of ks) for (const v of pool) { const j = judge(v, u, { ...base, ...ctx }, k); if (j && (!best.has(v.id) || best.get(v.id).score < j.score)) best.set(v.id, j); } return [...best.values()].sort((a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id))); };
  const relaxed = []; const enough = 1; let got = run(place);
  for (const step of LETGO) {
    if (got.length >= enough || !kinds.length) break;
    if (step === 'area' && place.centre) { got = run({ ...place, radius: WIDER_M }); if (got.length) relaxed.push('wider'); else { got = run({ coords: coords ?? place.centre }); if (got.length) relaxed.push('area'); } } else if (step === 'area' && u.place) { got = run({ anywhere: true }); if (got.length) relaxed.push('area'); }
    if (step === 'hours' && (base.asked || u.open) && !u.open) { got = run({ ...place, anyHours: true }); if (got.length) relaxed.push('hours'); }
    if (step === 'both' && (base.asked || u.open) && !u.open && (place.centre || u.place)) { got = run({ coords: coords ?? place.centre, anywhere: true, anyHours: true }); if (got.length) relaxed.push('area', 'hours'); }
    if (step === 'extra' && wants.length > 1) { for (const w of wants) { got = run(place, [[w]]); if (got.length) { relaxed.push('extra'); break; } } }
  }
  // One branch of a chain is enough, and one kind should not fill a mixed list.
  const seen = new Set(); const n = {}; const cap = kinds.length > 1 ? Math.ceil(limit / 4) : limit; const items = got.filter((x) => { const c = chainOf(x.item); if (seen.has(c)) return false; if ((n[x.item.category] ?? 0) >= cap && kinds.length > 1) return false; seen.add(c); n[x.item.category] = (n[x.item.category] ?? 0) + 1; return true; });
  const shown = items.slice(0, limit); const no = shown.filter((x) => x.open.state === 'unknown' && !x.open.skip).length;
  return { items: shown, total: got.length, relaxed, at: m.at, asked: m.asked, area, noHours: base.asked ? no : 0, noPrice: u.budget != null || u.cheap || u.free ? shown.filter((x) => x.price.amount == null).length : 0, needsPlace: u.near && !coords };
}

// "Dinner, then a view": one place for each thing asked, in the order asked, each reachable and not
// known to be closed when they would get there. Looks at the best few starts and keeps the best whole.
// Asked in the evening for something that needs daylight or a lunch that has gone: tomorrow, and `moved` says so.
export function combine(pool, u, o = {}) {
  if (u.steps.length < 2) return null; const p = compose(pool, u, o); if (p.stops.length || p.missing?.length || u.start) return p; const { now } = o; if (u.date && u.date !== dayText(now)) return p;
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); const q = compose(pool, { ...u, date: dayText(next) }, o); return q.stops.length ? { ...q, moved: true } : p;
}
function compose(pool, u, { now, coords = null, menus = null, market = 'DZ', taste = null } = {}) {
  const m = momentOf(u, now); const hour = m.at.getHours() * 60 + m.at.getMinutes(); const firstMeal = { lunch: 12 * 60 + 30, dinner: 19 * 60 + 30, breakfast: 9 * 60 }[u.steps[0][0]];
  // What comes before a meal is timed so that the meal falls at mealtime: a museum, then lunch.
  const mi = u.steps.findIndex((x, i) => i && ['lunch', 'dinner'].includes(x[0])); const lead = mi > 0 ? (u.steps[mi][0] === 'lunch' ? 12 * 60 + 45 : 20 * 60) - u.steps.slice(0, mi).reduce((a, x) => a + (DWELL[WANTS[x[0]].cats[0]] ?? 60) + 20, 0) : null;
  const nowish = !m.asked; let start = u.start ? hour : firstMeal ?? (lead ? Math.round(lead / 15) * 15 : nowish ? Math.ceil((hour + 20) / 15) * 15 : 14 * 60); let date = dayText(m.at); let moved = false; const nowM = now.getHours() * 60 + now.getMinutes(); if (date === dayText(now) && start < nowM) { const mealAt = firstMeal ?? (lead ? start : null); const gone = mealAt != null && nowM > mealAt + (firstMeal != null ? 90 : 30); if (gone && (u.date || u.start)) return { stops: [], missing: [], date }; if (gone) { date = dayText(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)); moved = true; } else start = Math.ceil((nowM + 20) / 15) * 15; } if (start >= 1440) { start -= 1440; date = dayText(new Date(m.at.getFullYear(), m.at.getMonth(), m.at.getDate() + 1)); }
  const MEAL = { lunch: [11 * 60 + 45, 14 * 60 + 30], dinner: [19 * 60, 22 * 60 + 30] };
  const lists = u.steps.map((w) => { const r = recommend(pool, { ...u, start: null, part: null, meal: null, date: null, open: false, steps: [], one: null, near: u.near }, { now, coords, menus, market, limit: 140, taste, wants: w }); return { items: r.items, relaxed: r.relaxed }; }); if (lists.some((l) => !l.items.length)) return { stops: [], missing: u.steps.filter((_, i) => !lists[i].items.length).map((w) => w[0]) };
  let best = null;
  for (const first of lists[0].items.slice(0, 24)) for (let begin = start, go = 0; go < 3; go += 1) {
    let wait = 0; const stops = []; let t = begin; let pos = null; let sum = 0; let spent = 0; const used = new Set(); let ok = true;
    for (let i = 0; i < lists.length && ok; i += 1) {
      const win = MEAL[u.steps[i][0]]; let pick = null;
      for (const x of i ? lists[i].items : [first]) {
        const p = posOf(x.item); if (used.has(chainOf(x.item)) || !p) continue; const d = pos ? haversineM(pos, p) : null; if (d != null && d > 9000) continue; if (pick && x.score + 0.8 - (d ?? 0) / 2500 <= pick.sc) continue; const trip = d == null ? null : travel(d); let arrive = t + (trip?.mins ?? 0); if (win && arrive < win[0] - 20) { wait = Math.min(150, win[0] - arrive); }
        const stay = DWELL[x.item.category] ?? 60; const o = openAt(x.item, atMin(date, arrive), Math.min(stay, 45)); if (o.state === 'closed' || afterDark(x.item, o, atMin(date, arrive))) continue; const dark = isDark(atMin(date, arrive)); const w = u.steps[i][0];
        if (dark && ['outdoor', 'tourism', 'culture'].includes(x.item.category) && !x.item.moments?.lit && o.state !== 'open') continue; if (dark && ['outdoor'].includes(x.item.category) && w !== 'view' && !x.item.moments?.lit) continue; if (x.price.amount != null && u.budget != null && spent + x.price.amount > u.budget) continue;
        const sc = x.score + (o.state === 'open' ? 0.8 : -0.3) - (d ?? 0) / 2500; if (!pick || sc > pick.sc) pick = { x, sc, arrive, stay, o, d, trip };
      }
      if (wait && i) { ok = false; break; } if (!pick) { ok = false; break; } stops.push({ item: pick.x.item, want: u.steps[i][0], arrive: pick.arrive, leave: pick.arrive + pick.stay, open: pick.o, distM: pick.d, travel: pick.trip, why: pick.x.why }); used.add(chainOf(pick.x.item)); sum += pick.sc; spent += pick.x.price.amount ?? 0; t = pick.arrive + pick.stay; pos = posOf(pick.x.item);
    }
    if (wait && !ok && go < 2) { begin += Math.ceil(wait / 5) * 5; continue; } // too early for the meal: the whole outing leaves later
    if (ok && (!best || sum > best.sum)) best = { stops, sum }; break;
  }
  const relaxed = [...new Set(lists.flatMap((l) => l.relaxed))]; return best ? { stops: best.stops, moved, date, start: best.stops[0].arrive, relaxed, at: atMin(date, best.stops[0].arrive) } : { stops: [], missing: [], date };
}
// Dated things that answer the wish: what is on, on that day, in that town. Never past, never moved.
export function datedFor(events, u, { bucket, now, inTown = () => true }) {
  if (!u.dated) return []; const day = u.date; return (events ?? []).filter((e) => bucket(e) && inTown(e) && !['cancelled', 'postponed'].includes(e.status) && (!u.dated.cats || u.dated.cats.includes(e.rawCategory ?? e.category)) && (!day || onDay(e, day, u.weekend)) && (u.budget == null || e.price == null || Number(e.price) <= u.budget) && (!u.free || Number(e.price) === 0 || e.tags?.includes?.('free'))).sort((a, b) => (Date.parse(a.startTime) < now) - (Date.parse(b.startTime) < now) || Date.parse(a.startTime) - Date.parse(b.startTime));
}
function onDay(e, day, weekend) { const h = (e.market === 'ZW' ? 2 : 1) * 3600e3; const a = new Date(Date.parse(e.startTime) + h).toISOString().slice(0, 10); const end = e.endTime ? new Date(Date.parse(e.endTime) + h - 1).toISOString().slice(0, 10) : a; const last = weekend ? new Date(Date.parse(`${day}T00:00:00Z`) + 864e5).toISOString().slice(0, 10) : day; return a <= last && end >= day; }
