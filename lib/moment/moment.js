// The moment engine: what fits *right now*, and what you could do next.
//
// Pure functions, no I/O. Every claim the UI makes from these results is derived from
// data we hold: a venue's published opening hours (read on the venue city's clock, see
// lib/live/venueHours), its coordinates, and its category. Nothing else.
//
// What it deliberately does NOT do:
//   - Guess. A place whose hours we cannot parse is never called "open", so it is never
//     put into a timed plan. (Design Bible: never invent an opening time.)
//   - Pretend walking times are routed. They are straight-line distance with a street
//     detour factor, and the UI says "about".
//   - Pretend dwell times are known. They are planning defaults per category, shown as
//     "allow about 1 h", which the person can see and ignore.

import { hoursStatus } from '../live/venueHours';
import { haversineM } from '../geo';
import { tasteFit, isForYou } from '../taste/taste';

// The time of day as a traveller thinks about it, on the market's wall clock.
// Boundaries are minutes since midnight; `late` wraps past midnight.
export const MOMENTS = [
  { key: 'morning', from: 5 * 60, to: 11 * 60, fits: ['cafe', 'outdoor', 'tourism', 'culture'] },
  { key: 'lunch', from: 11 * 60, to: 14 * 60 + 30, fits: ['restaurant', 'cafe', 'outdoor'] },
  { key: 'afternoon', from: 14 * 60 + 30, to: 18 * 60, fits: ['culture', 'tourism', 'outdoor', 'cafe', 'shopping', 'wellness'] },
  { key: 'evening', from: 18 * 60, to: 22 * 60, fits: ['restaurant', 'entertainment', 'cafe', 'nightlife', 'outdoor'] },
  { key: 'late', from: 22 * 60, to: 26 * 60, fits: ['nightlife', 'cafe', 'restaurant', 'entertainment'] },
  { key: 'night', from: 2 * 60, to: 5 * 60, fits: ['nightlife', 'cafe', 'restaurant'] },
];

export function momentOf(now) {
  const m = now.getHours() * 60 + now.getMinutes();
  for (const mo of MOMENTS) {
    if (mo.key === 'late') { if (m >= mo.from || m < 2 * 60) return mo; continue; }
    if (m >= mo.from && m < mo.to) return mo;
  }
  return MOMENTS[0];
}

// Planning defaults, minutes. Shown to the person as "allow about …".
export const DWELL = {
  restaurant: 75, cafe: 40, culture: 70, tourism: 50, outdoor: 45, shopping: 45,
  wellness: 90, entertainment: 90, nightlife: 90, sports: 90,
};
export function dwellFor(category) { return DWELL[category] ?? 60; }

// What tends to come next after a stop of this kind (first = best fit).
export const COMPLEMENTS = {
  restaurant: ['cafe', 'nightlife', 'outdoor', 'entertainment'],
  cafe: ['culture', 'tourism', 'outdoor', 'shopping', 'restaurant'],
  culture: ['cafe', 'tourism', 'restaurant', 'outdoor', 'culture'],
  tourism: ['cafe', 'culture', 'restaurant', 'outdoor'],
  outdoor: ['cafe', 'restaurant', 'culture', 'tourism'],
  shopping: ['cafe', 'restaurant', 'culture'],
  entertainment: ['restaurant', 'cafe', 'nightlife'],
  nightlife: ['nightlife', 'cafe', 'restaurant'],
  wellness: ['cafe', 'restaurant', 'outdoor'],
  sports: ['cafe', 'restaurant'],
};
// Never a stop in a timed chain: you don't "pop into" a hotel, and `other` is unknown.
const NOT_A_STOP = new Set(['hotel', 'other', 'travel']);
// Listed "open 24 hours" is often a map default for parks and squares. Nobody should be
// routed to a park, a sight or a shop between 23:00 and 06:00, whatever the listing says.
const NIGHT_UNFIT = new Set(['outdoor', 'tourism', 'culture', 'shopping', 'sports']);
export function sensibleAt(category, when) {
  const h = when.getHours();
  return !(NIGHT_UNFIT.has(category) && (h >= 23 || h < 6));
}

// Straight-line metres -> walking minutes, with a 1.3 street-detour factor at 4.5 km/h.
export function walkMins(m) { return m == null ? null : Math.max(1, Math.round((m * 1.3) / 75)); }

function at(now, plusMins) { return new Date(now.getTime() + plusMins * 60000); }

// "HH:MM" on the same wall clock as `now`.
export function clockAt(now, plusMins = 0) {
  const d = at(now, plusMins);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Is it open when you'd arrive, and for long enough to be worth going?
// Returns { closesInMins|null } when yes (null = open all day), or false.
export function openFor(hours, when, needMins) {
  const st = hoursStatus(hours, when);
  if (!st || !st.open) return false;
  if (st.closesInMins != null && st.closesInMins < needMins) return false;
  return { closesInMins: st.closesInMins };
}

const posOf = (it) => (it?.latitude != null && it?.longitude != null ? { lat: it.latitude, lng: it.longitude } : null);

// ---- Right now ----------------------------------------------------------------------
// Places open now, for long enough, that fit this moment. Diversified so one category
// never fills the row. Each result carries the reason it was chosen.
// taste (lib/taste): ranks their kinds of place higher — it never hides the rest, and the
// per-category cap below still keeps the row varied.
export function pickRightNow(venues, { now, origin = null, limit = 10, minOpenMins = 45, taste = null } = {}) {
  const mo = momentOf(now);
  const scored = [];
  for (const v of venues ?? []) {
    if (!v || NOT_A_STOP.has(v.category) || !sensibleAt(v.category, now)) continue;
    const open = openFor(v.hours, now, minOpenMins);
    if (!open) continue;
    const fitIdx = mo.fits.indexOf(v.category);
    const distM = origin ? haversineM(origin, posOf(v)) : null;
    let score = fitIdx === -1 ? 0 : 3 - Math.min(2, fitIdx * 0.6);
    score += (Number(v.rating) || 3.5) - 3.5;                          // -3.5..+1.5
    if (Number(v.reviewCount) >= 50) score += 0.3;                      // a rating that means something
    if (distM != null) score -= Math.min(3, distM / 1500);              // nearer is better, capped
    score += tasteFit(taste, v.category) * 1.5;                         // their kind of place
    scored.push({ item: v, score, distM, forYou: isForYou(taste, v.category), walk: distM != null && distM <= 2500 ? walkMins(distM) : null, closesInMins: open.closesInMins, closesAt: open.closesInMins == null ? null : clockAt(now, open.closesInMins) });
  }
  scored.sort((a, b) => b.score - a.score);
  const perCat = {};
  const out = [];
  for (const s of scored) {
    const c = s.item.category;
    if ((perCat[c] ?? 0) >= 2) continue;
    perCat[c] = (perCat[c] ?? 0) + 1;
    out.push(s);
    if (out.length >= limit) break;
  }
  return { moment: mo.key, picks: out };
}

// ---- Chains ---------------------------------------------------------------------------
// From a starting point, pick the next stops one at a time: each a short walk from the
// last, open when you'd arrive and for long enough to enjoy it, and a sensible follow-on
// to what you just did. Greedy on purpose: it's explainable ("open till 01:00, 6 min
// walk") and fast enough to recompute on every render.
//
// anchor:  the place you start at (stays for its dwell first), or null to start walking
//          from `origin` immediately.
// budget:  total minutes available, or null for "up to maxStops".
// lead:    categories the first new stop must be (a mood), or null.
export function buildChain({ anchor = null, origin = null, candidates, now, maxStops = 3, maxLegM = 1200, budget = null, interests = null, lead = null, taste = null } = {}) {
  const start = anchor ? posOf(anchor) : origin;
  if (!start) return { stops: [], totalMins: 0, reason: 'noLocation' };

  let t = 0;
  let pos = start;
  let prevCat = anchor?.category ?? null;
  const used = new Set(anchor ? [`${anchor.kind ?? 'venue'}-${anchor.id}`] : []);
  const stops = [];

  if (anchor) {
    const dwell = dwellFor(anchor.category);
    const open = openFor(anchor.hours, now, 20);
    stops.push({ item: anchor, isAnchor: true, walkMins: 0, arriveMin: 0, leaveMin: dwell, openNow: !!open, closesAt: open && open.closesInMins != null ? clockAt(now, open.closesInMins) : null });
    t = dwell;
  }

  const pool = (candidates ?? []).filter((c) => c && c.kind !== 'event' && !NOT_A_STOP.has(c.category) && posOf(c) && c.hours);
  while (stops.filter((s) => !s.isAnchor).length < maxStops) {
    const prefs = (prevCat && COMPLEMENTS[prevCat]) || momentOf(at(now, t)).fits;
    let best = null;
    for (const c of pool) {
      const key = `${c.kind ?? 'venue'}-${c.id}`;
      if (used.has(key)) continue;
      if (interests?.length && !interests.includes(c.category)) continue;
      // `lead`: the mood picks the FIRST stop; what follows is free to complement it.
      if (lead?.length && !stops.some((s) => !s.isAnchor) && !lead.includes(c.category)) continue;
      const d = haversineM(pos, posOf(c));
      if (d == null || d > maxLegM) continue;
      const w = walkMins(d);
      const dwell = dwellFor(c.category);
      const arrive = t + w;
      if (!sensibleAt(c.category, at(now, arrive))) continue;
      if (budget != null && arrive + dwell > budget) continue;
      const open = openFor(c.hours, at(now, arrive), Math.min(dwell, 45));
      if (!open) continue;
      const pi = prefs.indexOf(c.category);
      let score = pi === -1 ? 0 : 4 - pi;
      if (c.category === prevCat && c.category !== 'nightlife') score -= 2.5; // variety
      if (stops.some((s) => s.item.category === c.category)) score -= 1;
      score += ((Number(c.rating) || 3.5) - 3.5) * 1.2;
      score -= w / 10;
      score += tasteFit(taste, c.category) * 1.2;
      if (!best || score > best.score) best = { c, key, w, arrive, dwell, open, score };
    }
    if (!best) break;
    used.add(best.key);
    stops.push({
      item: best.c, isAnchor: false, walkMins: best.w, arriveMin: best.arrive, leaveMin: best.arrive + best.dwell,
      openNow: true, closesAt: best.open.closesInMins == null ? null : clockAt(at(now, best.arrive), best.open.closesInMins),
    });
    t = best.arrive + best.dwell;
    pos = posOf(best.c);
    prevCat = best.c.category;
  }
  return { stops, totalMins: t, reason: stops.some((s) => !s.isAnchor) ? null : 'nothingOpen' };
}

// Google Maps walking directions through every stop (opens the app on phones).
export function walkingRouteUrl(points) {
  const pts = (points ?? []).filter((p) => p && p.lat != null && p.lng != null);
  if (pts.length < 2) return null;
  const f = (p) => `${p.lat},${p.lng}`;
  const mid = pts.slice(1, -1).map(f).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${f(pts[0])}&destination=${f(pts[pts.length - 1])}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ''}&travelmode=walking`;
}

// ---- Around a plan ------------------------------------------------------------------
// For each stop of an outing, a couple of places a short walk away that make a good
// next move. When the stop has a date and time, an idea must be open when that stop
// ends (on THAT day's hours, not today's). Untimed stops get nearby ideas with no open
// claim at all, and the result says which is which.
//
// stops: [{ id, title, category, lat, lng, dayDate: 'YYYY-MM-DD'|null, startTime: 'HH:MM'|null, durationMins|null }]
export function stopEnd(stop) {
  if (!stop?.dayDate || !stop?.startTime) return null;
  const [y, mo, d] = stop.dayDate.split('-').map(Number);
  const [h, mi] = stop.startTime.split(':').map(Number);
  if (![y, mo, d, h, mi].every(Number.isFinite)) return null;
  const start = new Date(y, mo - 1, d, h, mi);
  return new Date(start.getTime() + (stop.durationMins || dwellFor(stop.category)) * 60000);
}

export function aroundPlan({ stops, pool, exclude = new Set(), perStop = 2, maxStops = 4, maxM = 700 } = {}) {
  const taken = new Set(exclude);
  const out = [];
  for (const stop of (stops ?? []).filter((s) => s.lat != null && s.lng != null).slice(0, maxStops)) {
    const when = stopEnd(stop);
    const prefs = COMPLEMENTS[stop.category] ?? ['cafe', 'restaurant', 'culture'];
    const scored = [];
    for (const c of pool ?? []) {
      if (!c || NOT_A_STOP.has(c.category) || taken.has(c.id) || c.latitude == null) continue;
      const d = haversineM({ lat: stop.lat, lng: stop.lng }, { lat: c.latitude, lng: c.longitude });
      if (d == null || d > maxM || d < 15) continue;
      const w = walkMins(d);
      let open = null;
      if (when) {
        const arrive = new Date(when.getTime() + w * 60000);
        if (!sensibleAt(c.category, arrive)) continue;
        open = openFor(c.hours, arrive, 30);
        if (!open) continue;
      }
      const pi = prefs.indexOf(c.category);
      const score = (pi === -1 ? 0 : 4 - pi) + ((Number(c.rating) || 3.5) - 3.5) * 1.2 - w / 8;
      scored.push({ item: c, walkMins: w, score, closesAt: open && open.closesInMins != null && when ? clockAt(new Date(when.getTime() + w * 60000), open.closesInMins) : null, openAllDay: !!open && open.closesInMins == null });
    }
    scored.sort((a, b) => b.score - a.score);
    const ideas = [];
    for (const s of scored) {
      if (ideas.length >= perStop) break;
      if (ideas.some((i) => i.item.category === s.item.category)) continue; // two different kinds of next move
      ideas.push(s);
      taken.add(s.item.id);
    }
    if (ideas.length) out.push({ stop, timed: !!when, after: when ? clockAt(when) : null, ideas });
  }
  return out;
}
