// A sentence about an outing, handed to the planner that knows occasions (lib/occasion). Pure.
//
// Comparing with ChatGPT's own answers to the same 62 requests (tools/experience/vs-chatgpt.mjs) showed
// that half of them got a list and no plan here, and that "a birthday for eight" was planned by the older
// search rules. Now: when somebody says who is coming, what is being marked or how it should feel, the
// day is composed for that; what they named (sushi, a museum, a view) is in it or the older answer stands.
import { haversineM } from '../geo';
import { planDay, seeded, hhmm } from '../architect/day';
import { WANTS } from './understand';
import { evidence, planFor } from './recommend';
import { AREAS, SPOTS } from './areaList';
import { cityAt, cityOf } from '../places/cities';
import { traitsOf } from '../occasion/traits';

const min = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)); const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; const plus = (now, n) => day(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
const MEALS = ['food', 'lunch', 'dinner', 'breakfast']; const VAGUE = ['culture', 'night', ...MEALS];
const ownDay = (u) => u.wants.some((w) => (WANTS[w].slot === 'sleep' && !u.days) || ['hammam', 'spa', 'shopping', 'mall', 'market', 'pool', 'sport'].includes(w)); // built around one errand, not an occasion

// Is this an outing to compose, rather than a place to find?
export const isOuting = (u) => !!u && !(u.unknown.includes('workshop') && !u.wants.some((w) => w !== 'food' && w !== 'traditional')) && !u.dated && !u.near && !ownDay(u) && !u.open && !!(u.who || u.occasion || u.moods.length || u.planned) && u.concepts >= 2;

// What was said, as the planner wants it. Nothing said is filled in with the plainest reading.
export function specOf(u, { now, market = 'DZ' }) {
  const today = day(now); const nowM = now.getHours() * 60 + now.getMinutes(); const soon = Math.ceil((nowM + 20) / 15) * 15; const evening = ((u.wants.includes('dinner') || u.wants.includes('night')) && u.part !== 'afternoon') || u.part === 'evening' || u.part === 'tonight'; const whole = (u.hours ?? 0) >= 8 && !u.part;
  let date = u.date ?? today; let moved = false; let start = u.start ? min(u.start) : whole ? 600 : u.wants.includes('lunch') || (u.wants.includes('food') && !evening) ? 690 : u.wants.includes('breakfast') ? 540 : evening ? 1110 : ['birthday', 'celebration'].includes(u.occasion) && u.who !== 'family' ? 1050 : u.who === 'family' ? 840 : 900;
  if (date === today && start < nowM) { if (whole && !u.date && nowM > 13 * 60) { date = plus(now, 1); moved = true; } else if (u.date || soon <= 20 * 60 + 30) start = soon; else { date = plus(now, 1); moved = true; } }
  if (start > 21 * 60 + 30) return null; // after that it is one place, not an outing
  const hours = u.hours ? [3, 5, 8, 12].find((h) => h >= Math.min(12, u.hours)) : u.wants.includes('dinner') && start < 17 * 60 + 15 ? 8 : start >= 19 * 60 + 30 ? 3 : 5; const who = u.teens && u.who === 'family' ? 'friends' : u.who ?? null; // teenagers want something to do
  const vibe = u.setting === 'outdoor' && !u.occasion ? 'outdoors' : u.wants.includes('night') || (u.moods.includes('lively') && start >= 18 * 60 && u.who !== 'family') ? 'nightlife' : u.moods.includes('quiet') && !u.who && !u.occasion ? 'chill' : 'surprise';
  return { market, date, start: hhmm(start), hours, budget: u.free ? 0 : u.budget ?? Infinity, people: u.people ?? (u.who === 'date' ? 2 : 1), who, occasion: u.occasion ?? null, vibe, walk: u.transport === 'foot', indoor: u.setting === 'indoor', moved };
}

export function planAsked(pool, u, o = {}) {
  const { now, coords = null, menus = null, market = 'DZ' } = o; const older = () => planFor(pool, u, o); if (!isOuting(u)) return older();
  const spec = specOf(u, { now, market }); if (!spec) return older(); if (u.place && !SPOTS[market]?.some((x) => x.key === u.place)) return older(); // a town or a street: found by address
  const at = AREAS[market]?.find((x) => x.key === u.area) ?? SPOTS[market]?.find((x) => x.key === u.place) ?? null; const steps = (u.steps.length ? u.steps : u.one?.length ? [u.one] : u.wants.map((w) => [w])).map((ws) => ws.filter((w) => WANTS[w].slot !== 'sleep')).filter((ws) => ws.length).flatMap((ws) => (ws.length > 1 && ws.includes('sweet') ? [ws.filter((w) => w !== 'sweet'), ['sweet']] : [ws]));
  const dry = u.unknown.includes('alcoholFree') || u.unknown.includes('women') || u.teens; // asked for no alcohol: no bar, whatever else it offers
  const DO = u.who === 'family' && !u.teens ? ['kids', 'play', 'make', 'nature'] : ['play', 'show', 'make']; const proves = (c, w) => (w === 'fun' ? DO.some((k) => ['source', 'name'].includes(traitsOf(c).has[k])) : w === 'hike' ? c.category === 'outdoor' && !!traitsOf(c).has.nature : found(c, w)); const found = (c, w) => !(w === 'sweet' && !['cafe', 'restaurant'].includes(c.category)) && (evidence(c, w, menus)?.strength ?? 0) > 0.5; const must = steps.map((all) => ({ all, ws: all.filter((w) => !VAGUE.includes(w)) })).filter((x) => x.ws.length).map(({ all, ws }) => { const cats = WANTS[ws[0]].cats; const eat = all.some((w) => MEALS.includes(w)) || (cats[0] === 'restaurant' && !['view', 'rooftop'].includes(ws[0])); return { ws, soft: ws.every((w) => w === 'fun'), slot: eat ? 'meal' : cats[0] === 'cafe' ? 'cafe' : 'do', test: (c) => (!eat || c.category === 'restaurant') && ws.every((w) => proves(c, w)) }; });
  const treat = u.wants.includes('sweet') && !u.wants.some((w) => ['night', 'live'].includes(w)); // dessert after dinner is not a bar
  const no = (c) => (treat && c.category === 'nightlife') || (dry && (c.category === 'nightlife' || /\b(bar|pub|lounge|brasserie)\b/i.test(c.title))) || u.avoid.some((w) => proves(c, w) || (['bar', 'night'].includes(w) && c.category === 'nightlife') || (MEALS.includes(w) && c.category === 'restaurant'));
  // The city they named, else the one they are in, else the first.
  const home = coords ? cityAt(coords.lat, coords.lng) : null; const city = cityOf(u.city) ?? home ?? cityOf('algiers'); const centre = market === 'DZ' ? city : null; const key = city.key === 'algiers' ? null : city.key;
  if (u.days) { const days = weekend(pool.filter((c) => !no(c)), u, { ...spec, must, centre }, { now, menus }); return days ? { ...days[0], idea: true, city: key, days: days.map((d) => ({ ...d, city: key })) } : older(); }
  let best = null;
  // A night out where no bar or club is known is still an evening out.
  const tries = (at ? [Math.max(2500, at.r ?? 0), 6000] : [null]).flatMap((r) => (spec.vibe === 'nightlife' ? [[r, 'nightlife'], [r, 'surprise']] : [[r, spec.vibe]]));
  for (const [r, vibe] of tries) {
    const cands = pool.filter((c) => !no(c) && (r == null || (c.latitude != null && haversineM(at, { lat: c.latitude, lng: c.longitude }) < r)));
    const p = planDay(cands, { ...spec, vibe, must, centre }, { rng: seeded(JSON.stringify([spec.date, spec.start, spec.who, spec.occasion, u.area, u.wants])), menus });
    const met = must.reduce((a, _, i) => a + (must[i].soft ? 1 : ((p.met ?? 0) >> i) & 1), 0); const eats = (lo, hi) => p.stops.some((s) => s.item.category === 'restaurant' && s.arrive >= lo && s.arrive <= hi);
    if (p.stops.length < 2 || met < must.length || (u.wants.includes('dinner') && !eats(18 * 60, 1440)) || (u.wants.includes('lunch') && !eats(0, 15 * 60 + 30)) || (u.wants.includes('food') && !eats(0, 1440))) continue;
    best = { ...p, relaxed: r === 6000 ? ['area'] : [] }; break;
  }
  if (!best) return older();
  return { ...best, city: key, idea: true, moved: spec.moved, date: spec.date, start: best.stops[0].arrive, spec, laid: best, stops: best.stops.map((s) => ({ ...s, want: null })) };
}

// Two or three whole days, each its own outing, never the same place twice. What they named is spread over
// the days; if one of the things is in none of them, there is no plan and the lists answer instead.
function weekend(pool, u, spec, { now, menus }) {
  const at = u.date && u.weekend && new Date(`${u.date}T12:00:00`).getDay() === 6 ? 6 : 0; const first = u.date ? new Date(`${u.date}T12:00:00`) : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12); const used = new Set(); const out = []; let left = spec.must; const seen = (c) => used.has(c.id);
  for (let i = 0; i < u.days; i += 1) {
    const date = plus(first, i + at); const ask = { ...spec, date, start: '10:00', hours: 8, moved: false }; const cands = pool.filter((c) => !seen(c)); const o = () => ({ rng: seeded(JSON.stringify([date, spec.who, u.wants, i])), menus });
    let must = left.slice(0, Math.max(1, Math.ceil(left.length / (u.days - i)))); let p = planDay(cands, { ...ask, must }, o()); if (p.stops.length < 2) { must = []; p = planDay(cands, { ...ask, must }, o()); } if (p.stops.length < 2) return null;
    left = left.filter((m) => { const k = must.indexOf(m); return k < 0 || !((p.met ?? 0) >> k & 1); }); p.stops.forEach((s) => used.add(s.item.id)); out.push({ ...p, date, start: p.stops[0].arrive, spec: ask, laid: p, relaxed: [], moved: false, idea: true, stops: p.stops.map((s) => ({ ...s, want: null })) });
  }
  return left.some((m) => !m.soft) ? null : out;
}
