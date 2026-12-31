// A plan for an occasion. Pure; rng is injectable.
//
// The old way took the best thing near where you are, then the next, until the hours ran out: seven
// ordinary stops. This one works the way a friend who knows the city does:
//   1. what kind of day is it (lib/occasion/profiles), and how many things belong in it;
//   2. its shape: something at the heart of it, the light before sunset, a meal that is worth sitting
//      down for, a pause, and room to talk; empty time is allowed;
//   3. whole plans are compared, not single stops: how much each stop gives this occasion, whether they
//      differ from each other, how much of the day goes on the road, what is known about hours and money;
//   4. if nothing deserves a place in the shape, the place stays empty. A shorter plan is a better plan.
import { hoursStatus } from '../live/venueHours';
import { haversineM } from '../geo';
import { inTheOpen, isDark, partOf, suits, sunsetMins, nightKind } from '../time/dayParts';
import { DWELL } from '../moment/moment';
import { chainKey, eligible, qualityScore } from '../architect/select';
import { profileFor } from './profiles';
import { sureOf, traitsOf, winding } from './traits';

const posOf = (v) => (v?.latitude != null && v?.longitude != null ? { lat: v.latitude, lng: v.longitude } : null);
const OUTSIDE = ['outdoor', 'tourism']; const DOING = ['culture', 'tourism', 'outdoor', 'entertainment', 'wellness', 'music_event', 'festival'];

// What a place is worth to this occasion, 0..1, and which traits say so.
export function worth(c, prof) {
  const t = traitsOf(c); if (prof.noCats.includes(c.category) || prof.not.some((k) => (k === 'kids' ? t.has.kids : t[k]) && !(k === 'worship' && t.has.notable && prof.key === 'visitors'))) return null;
  let miss = 1; const why = []; for (const [k, how] of Object.entries(t.has)) { const w = (prof.want[k] ?? 0) * sureOf(how); if (w <= 0) continue; miss *= 1 - Math.min(0.95, w * 0.75); why.push([k, w, how]); }
  const n = Number(c.reviewCount) || 0; const known = t.has.notable ? 0.75 : 0; const q = Math.max(qualityScore(c), known);
  why.sort((a, b) => b[1] - a[1]); return { v: 0.6 * (1 - miss) + 0.4 * q, fit: 1 - miss, q, n, why: why.slice(0, 3).map(([k, , how]) => ({ k, how })), t };
}

const seenOpen = new WeakMap(); // the same question is asked for many plans
function openFor(c, when, stay) { let m = seenOpen.get(c); if (!m) seenOpen.set(c, m = new Map()); const k = `${+when}|${stay}`; if (!m.has(k)) { if (m.size > 400) m.clear(); m.set(k, readOpen(c, when, stay)); } return m.get(k); }
function readOpen(c, when, stay) {
  const st = hoursStatus(c.hours, when); if (!st) return inTheOpen(c, when, stay) ? { state: 'unknown', air: true } : { state: 'unknown' }; if (!st.open || (st.closesInMins != null && st.closesInMins < stay)) return { state: 'closed' };
  const m = when.getHours() * 60 + when.getMinutes() + (st.closesInMins ?? 0); return { state: 'open', closes: st.closesInMins == null ? null : `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` };
}

// Where the sun is judged from: the city of the plan.
export const sunAt = (req) => ({ ...(({ lat, lng } = {}) => (lat == null ? {} : { lat, lng }))(req.near ?? req.centre ?? {}), offsetH: req.market === 'ZW' ? 2 : 1 });

// The shape of the day: roles with the hours they can start in, in order.
export function shapeOf(prof, start, end, date, where) {
  const hours = (end - start) / 60; const most = prof.most[[3, 5, 8, 12].find((h) => hours <= h) ?? 12]; const sun = sunsetMins(new Date(`${date}T12:00:00`), where); const S = [];
  const lunch = start <= 12 * 60 + 45 && end >= 13 * 60 + 30; const dinner = end >= 20 * 60 + 15 && start <= 21 * 60 + 15; const golden = prof.golden && !prof.indoor && start <= sun - 40 && end >= sun && !(dinner && start > sun - 40);
  const put = (role, lo, hi, rank) => S.push({ role, lo: Math.max(lo, start), hi, rank });
  const day = sun - start; // minutes of daylight ahead
  if (prof.table && !lunch && start >= 13 * 60 && start <= 14 * 60 + 30) put('meal', start, start + 40, 0.5); // someone out to eat starts at a table
  if (lunch) put('meal', 12 * 60, 13 * 60 + 45, dinner ? 3.5 : 2);
  if (day >= 60 || start >= sun - 60) { const night = start >= sun - 60; if (!golden || day >= 150) put('heart', start, night ? start + 60 : lunch && start < 11 * 60 + 15 ? 11 * 60 + 15 : lunch ? sun - 130 : sun - 100, 1); }
  if (lunch && start < 11 * 60 + 15 && day >= 330) put('second', 13 * 60 + 30, sun - 150, 4);
  if (golden) put('golden', sun - 70, sun - 15, 2.2);
  if (prof.pause && hours >= (prof.pause === 'first' ? 2.5 : 4.5)) prof.pause === 'first' ? put('pause', start, start + 30, 1.5) : put('pause', Math.max(start + 60, lunch ? 14 * 60 + 45 : start + 60), sun - 60, 5);
  if (dinner) put('meal', Math.max(18 * 60 + 45, start), Math.max(20 * 60 + 45, start + 45), start > 18 * 60 ? 1 : 1.8);
  if (prof.after && end >= 22 * 60 + 15) put('after', 20 * 60 + 30, end - 45, 4.5);
  // An afternoon with one thing in it is not an outing: something else, different from the first.
  if (!lunch && !dinner && hours >= 4 && !golden) put('second', start + 90, end - 75, 3);
  if (start >= sun - 60 && !S.some((x) => x.role === 'heart')) put('heart', start, start + 60, 2.5);
  const keep = [...S].sort((a, b) => a.rank - b.rank).slice(0, most); return S.filter((x) => keep.includes(x)).sort((a, b) => a.lo + a.hi - b.lo - b.hi);
}

const STAY = { meal: 85, pause: 45, golden: 50, heart: null, second: null, after: 90 };
const SWEET = /glac|gelat|p[aâ]tiss|sweet|cr[eêè]p|dessert|gaufre|waffle|donut|chocol|حلوي|مثلجات/i; // what a place calls itself
const MINFIT = { heart: 0.32, second: 0.35, golden: 0.4, after: 0.3, pause: 0, meal: 0 };

// cands, req as in lib/architect/day.planDay; tools = { travel, priceOf, atMin } from there.
// -> [{ item, role, slot, arrive, leave, trip, m, open, price, why }] or null when there is no such occasion
// A town with few places inside a short drive: an afternoon there may go as far as a day would (the drive itself is still limited).
const sparse = (cands, req) => !req.near && !!req.centre && cands.filter((c) => { const p = posOf(c); return p && haversineM(req.centre, p) < 16000; }).length < 40;
export function composeOccasion(cands, req, { rng, exclude, stale = new Set(), start, end, travel, priceOf, atMin, events = [] }) {
  const prof = { ...profileFor(req), indoor: !!req.indoor }; const near = req.near ?? req.centre ?? null; const where = sunAt(req); const shape = shapeOf(prof, start, end, req.date, where); if (!shape.length) return null; const budget = req.budget ?? Infinity;
  const reach = req.near && req.walk ? 2300 : req.near ? 15000 : (end - start) >= 480 || sparse(cands, req) ? (req.centre?.km ?? 30) * 1000 : 16000; const far = (end - start) >= 480 ? 50 : 40; const key = (c) => `${c.kind}-${c.id}`;
  // In the rain or the heat: under a roof. On foot: nothing that needs a road.
  const roofed = (c) => { const t = traitsOf(c); if (['restaurant', 'cafe', 'nightlife'].includes(c.category)) return true; if (c.category === 'outdoor') return false; if (t.has.garden || t.has.nature || t.has.sea) return !!t.has.art && c.category === 'culture'; return c.category !== 'tourism' || !!(t.has.art || t.has.show) || /palais|palace|\bdar\b|basili|cath/i.test(c.title ?? ''); };
  // `must`: what the person named. Each asks for a kind of stop; a place that is one belongs, whatever the occasion usually avoids.
  const must = req.must ?? []; const hits = (c) => must.reduce((a, m, i) => (m.test(c) ? a | (1 << i) : a), 0); const anyway = { ...prof, noCats: [], not: [] };
  const all = eligible(cands, { vibe: req.vibe === 'outdoors' ? 'outdoors' : null }).filter((c) => c.kind !== 'event' && posOf(c) && (!req.indoor || roofed(c))).map((c) => { const hit = must.length ? hits(c) : 0; return { c, hit, w: worth(c, hit ? anyway : prof), p: posOf(c), price: priceOf(c) }; }).filter((x) => x.w && (!near || haversineM(near, x.p) < reach));
  const shows = events.map((e) => ({ c: e.c, w: worth(e.c, prof), p: posOf(e.c), price: priceOf(e.c), at: e.at, stay: e.stay })).filter((x) => x.w && x.p && x.w.fit > 0.25 && (!near || haversineM(near, x.p) < reach));
  const noise = new Map([...all, ...shows].map((x) => [x, 0.76 + 0.48 * rng()]));
  // Candidates for each part of the shape, judged at the hour it would be.
  const forRole = (s) => { const mid = atMin(req.date, Math.max(s.lo, Math.min(s.hi, s.lo + 20))); const dark = isDark(mid, where); const part = partOf(mid); const out = [];
    for (const x of all) { const { c, w } = x; const cat = c.category; let v = w.v; const named = !!x.hit && must.some((m, i) => x.hit & (1 << i) && m.slot === 'do'); if (w.t.stage) continue; // a stage without a programme is a closed door
      const stay = Math.round((STAY[s.role] ?? DWELL[cat] ?? 60) * (['meal', 'after'].includes(s.role) ? 1 : prof.linger) / 5) * 5;
      if (s.role === 'meal') { if (cat !== 'restaurant') continue; if (!x.hit && prof.dine === 'fine' && (w.t.fast || (w.n < 25 && !['local_food', 'terrace'].some((k) => w.t.has[k] === 'source')) || (w.n >= 25 && Number(c.rating) < 4.1)) && !w.t.has.view && !w.t.has.notable) continue; v = 0.6 * qualityScore(c) + 0.4 * Math.min(1, w.fit * 1.3) - (w.t.fast ? 0.12 : 0) + (c.hasMenu ? 0.03 : 0); }
      else if (s.role === 'pause') { if (cat !== 'cafe') continue; if (w.n < 8 && !x.hit) continue; v = 0.8 * qualityScore(c) + 0.2 * w.fit; }
      else if (s.role === 'after' && cat === 'cafe' && prof.after !== 'must' && !w.t.has.show && !w.t.has.night && !w.t.has.view) { if (w.n < 15 || !(SWEET.test(c.title) || c.hours)) continue; v = (SWEET.test(c.title) ? 0.3 : 0.15) + 0.3 * qualityScore(c); } // something sweet after dinner; the hours and the distance are judged below
      else if (s.role === 'after') { const k = nightKind(c)?.kind; if (!named && !(w.t.has.show || w.t.has.night || w.t.has.play || (w.t.has.view && (!OUTSIDE.includes(cat) && cat !== 'culture' || c.moments?.lit))) || (dark && OUTSIDE.includes(cat) && !c.moments?.lit) || cat === 'culture' && !w.t.has.show) continue; if (cat === 'restaurant' && !['rooftop', 'live_music', 'lounge'].includes(k)) continue; if (w.t.has.night) v += prof.after === 'must' ? 0.3 : 0.1; }
      else { if (!DOING.includes(cat) && !(cat === 'nightlife' && dark) && !(cat === 'sports' && w.t.has.play) && !named) continue; if (w.fit < MINFIT[s.role] && !named) continue; if (dark && (OUTSIDE.includes(cat) || ((w.t.has.garden || w.t.has.nature) && !w.t.has.play && !w.t.has.show)) && !c.moments?.lit) continue; if (s.role === 'golden' && !(w.t.has.view || w.t.has.sea)) continue; if (s.role === 'golden') v = 0.35 * v + 0.65 * Math.max(sureOf(w.t.has.view), 0.75 * sureOf(w.t.has.sea)) * (0.5 + 0.5 * w.q);
        if (s.role === 'heart' && prof.heart.some((k) => w.t.has[k])) v += 0.12 * (1 - prof.heart.findIndex((k) => w.t.has[k]) / prof.heart.length); if (!named && part === 'evening' && dark && suits(c, part, { dark }).score < 0.3) continue; }
      if (exclude.has(key(c))) v *= 0.45; else if (stale.has(c.id)) v *= 0.8; out.push({ x, v: v * noise.get(x), stay }); }
    // An event has its own hour, and only happens that day: worth more than what is always there.
    if (!['meal', 'pause'].includes(s.role)) for (const x of shows) if (x.at >= s.lo - 30 && x.at <= s.hi + 45) out.push({ x, v: (x.w.v + 0.35) * noise.get(x) * (exclude.has(key(x.c)) ? 0.45 : 1), stay: x.stay });
    out.sort((a, b) => b.v - a.v); return must.length ? [...out.filter((o) => o.x.hit).slice(0, 30), ...out.filter((o) => !o.x.hit).slice(0, 30)] : out.slice(0, 45); };
  let beam = [{ stops: [], t: start, pos: req.near ?? null, score: 0, spent: 0, seen: {}, cats: {}, met: 0 }];
  for (const s of shape) { const opts = forRole(s); const next = [];
    for (const b of beam) { next.push({ ...b, score: b.score - (s.role === 'meal' ? (b.show ? 0.15 : start < 15 * 60 ? 0.3 : start >= 20 * 60 + 30 && !prof.table && prof.dine !== 'fine' ? 0.12 : 0.5) : s.role === 'after' && prof.after === 'must' ? 0.4 : 0.12) }); // leaving it out is allowed; going without dinner is worse, unless a concert is why
      for (const o of opts) { const { c, w, p, price } = o.x; if (b.stops.some((y) => y.item === c || chainKey(y.item.title) === chainKey(c.title))) continue; if (price.amount != null && b.spent + price.amount > budget) continue;
        const m = b.pos ? haversineM(b.pos, p) : null; if (req.walk && b.stops.length && m > 1500) continue; const trip = m == null ? null : travel(m, winding(b.stops.at(-1)?.item) || winding(c)); if (trip && trip.mins > (b.stops.length ? far : 60)) continue; const arrive = o.x.at ?? Math.ceil(Math.max(s.lo, b.t + (trip?.mins ?? 0)) / 5) * 5; const prev = b.stops.at(-1); const late = o.x.at != null ? Math.ceil((b.t + (trip?.mins ?? 0) - o.x.at) / 5) * 5 : 0; const trim = late > 0 && prev?.role === 'meal' && prev.leave - prev.arrive - late >= 55 ? late : 0; // dinner before a concert is a little quicker
        if ((o.x.at != null ? late > trim : arrive > s.hi) || arrive + o.stay > end + 20) continue;
        const when = atMin(req.date, arrive); const open = c.kind === 'event' ? { state: 'open' } : openFor(c, when, Math.min(o.stay, 40)); if (open.state === 'closed') continue; const sweet = s.role === 'after' && c.category === 'cafe'; if (s.role === 'after' && (sweet ? !b.stops.some((y) => y.role === 'meal') || trip?.how !== 'walk' || trip.mins > 15 || (open.state === 'unknown' && arrive > 22 * 60) : open.state === 'unknown' || trip?.mins > 25)) continue; // late in the evening nobody crosses town for a maybe
       
        // Closing before the usual visit ends: a shorter visit, if most of it is left.
        const left = open.closes ? hoursStatus(c.hours, when).closesInMins : null; const stay = left != null && left < o.stay ? Math.floor(left / 5) * 5 : o.stay; if (stay < o.stay * 0.7) continue;
        const wild = OUTSIDE.includes(c.category) && (w.t.has.sea || w.t.has.nature || w.t.has.view); let v = (o.v - (o.stay - stay) * 0.002) * (open.state === 'unknown' ? (s.role === 'after' || (w.t.has.show && c.category !== 'cafe') ? 0.35 : wild ? 0.92 : s.role === 'meal' ? 0.6 : 0.7) : 1);
        v -= (trip ? Math.max(0, trip.mins - 15) * 0.009 : 0); const wait = b.stops.length ? arrive - b.t - (trip?.mins ?? 0) : 0; v -= Math.max(0, wait - 45) * 0.0015;
        if (!['meal', 'pause'].includes(s.role)) { const main = w.why[0]?.k; v -= (b.seen[main] ?? 0) * 0.16 + (b.cats[c.category] ?? 0) * 0.08; }
        const seen = { ...b.seen }; if (!['meal', 'pause'].includes(s.role)) w.why.slice(0, 2).forEach(({ k }) => { seen[k] = (seen[k] ?? 0) + 1; });
        next.push({ stops: [...(trim ? [...b.stops.slice(0, -1), { ...prev, leave: prev.leave - trim }] : b.stops), { item: c, role: s.role, slot: s.role === 'meal' ? 'meal' : s.role === 'pause' ? 'cafe' : 'do', arrive, leave: arrive + stay, trip: b.stops.length ? trip : null, m, open, price, why: w.why, rated: w.n >= 60 && Number(c.rating) >= 4.4 }], t: arrive + stay, pos: p, score: b.score + v + (o.x.hit & ~b.met ? 0.7 : 0), met: b.met | (o.x.hit ?? 0), show: b.show || c.kind === 'event', spent: b.spent + (price.amount ?? 0), seen, cats: { ...b.cats, [c.category]: (b.cats[c.category] ?? 0) + 1 } }); } }
    // Keep the best, but not forty variations on one opening.
    next.sort((a, b) => b.score - a.score); const heads = {}; beam = next.filter((b) => { const h = b.stops[0]?.item.id ?? '-'; heads[h] = (heads[h] ?? 0) + 1; return heads[h] <= 8; }).slice(0, 48); }
  if (must.length) { const n = (b) => must.reduce((a, _, i) => a + ((b.met >> i) & 1), 0); const top = Math.max(...beam.map(n)); beam = beam.filter((b) => n(b) === top); }
  const does = (b) => b.stops.some((x) => !['meal', 'pause'].includes(x.role)); // one great place an hour away is not an outing when two nearer ones make one
  const best = (start >= 18 * 60 ? null : beam.find((b) => b.stops.length > 1 && does(b)) ?? beam.find(does)) ?? beam.find((b) => b.stops.length); /* an evening may be a good dinner; a day may not */ if (!best?.stops.length) return null;
  const tally = {}; best.stops.filter((x) => !['meal', 'pause'].includes(x.role)).forEach((x) => x.why.forEach(({ k }) => { tally[k] = (tally[k] ?? 0) + (prof.want[k] ?? 0); })); const theme = Object.entries(tally).filter(([k]) => !['notable', 'walk', 'terrace'].includes(k)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { hungry: shape.filter((s) => s.role === 'meal').length > best.stops.filter((s) => s.role === 'meal').length, stops: best.stops, met: best.met, theme, key: prof.key, sunset: sunsetMins(new Date(`${req.date}T12:00:00`), where) };
}
