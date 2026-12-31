// The time of day, and what suits it. Pure: no React, no network, no clock of its own.
//
// One rule book for Discover, the Feed and the planner. `now` is always a wall-clock Date in
// the place's own market (lib/live/venueHours marketNow), or the time someone ASKED for: a
// request for tomorrow evening is judged at tomorrow evening, whatever the hour is now.
//
// What a place is like at a given time comes from evidence only: its published opening hours,
// its category, words in its own name, and `moments`, the facts read from its own site or a
// named source (migration 20261228120000: every one carries where it was read). Being open
// late is not the same as being good at night, and is never treated as such.
import { hoursStatus } from '../live/venueHours';
import { isOpenAir } from '../places/openAir';

export const PARTS = [
  { key: 'morning', from: 5 * 60, to: 12 * 60 },
  { key: 'afternoon', from: 12 * 60, to: 17 * 60 },
  { key: 'evening', from: 17 * 60, to: 21 * 60 },
  { key: 'tonight', from: 21 * 60, to: 29 * 60 }, // until 05:00
];
const mins = (d) => d.getHours() * 60 + d.getMinutes();
export function partOf(now) { const m = mins(now); return (PARTS.find((p) => m >= p.from && m < p.to) ?? PARTS[3]).key; }
export function partAfter(key) { return PARTS[(PARTS.findIndex((p) => p.key === key) + 1) % 4].key; }

// Sunset in minutes after midnight, local time (NOAA's short formula, good to a few minutes).
export function sunsetMins(date, { lat = 36.75, lng = 3.06, offsetH = 1 } = {}) {
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 864e5);
  const g = (2 * Math.PI / 365) * (day - 1 + 0.75); const r = Math.PI / 180;
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec)) - Math.tan(lat * r) * Math.tan(dec)) / r;
  return Math.round(720 - 4 * (lng - ha) - eq + offsetH * 60);
}
export function isDark(now, where) { const m = mins(now); return m < 6 * 60 || m > sunsetMins(now, where) + 20; }

// ---- What kind of night place, and how we know ---------------------------------------
const NAMED = [
  ['rooftop', /\brooftop\b|\bsky ?(bar|lounge)\b/i], ['live_music', /\bpiano[- ]?bar\b|\bcabaret\b|\blive music\b|\bjazz\b|\bkaraok/i],
  ['bowling', /\bbowling\b/i], ['lounge', /\blounge\b/i], ['club', /\b(night ?club|disco(th[eè]que)?)\b/i], ['billiards', /\bbillards?\b|\bbilliards\b/i], ['cinema', /\bcin[eé]mas?\b/i],
];
// A cinema archive, a film workshop or a technicians' association is not an evening out.
// A console room or an internet café is somewhere to pass an hour, not a night out.
export const GAMES = /play ?station|\bps ?[345]\b|salle de jeux|\bgam(e|es|ing|er|erz)\b|cyber/i;
const KIDS = /enfants?\b|\bkids?\b|\bchild(ren)?s?\b|أطفال|\bjunior\b/i; // a play centre is not an evening out for grown-ups
const NOT_NIGHT = /association|audiovisuel|conseil|technicien|national cinema centre|academy|acad[eé]mie|traiteur/i;
export function nightKind(p) {
  if (p?.moments?.kind) return { kind: p.moments.kind, from: 'source' };
  const name = p?.title ?? p?.name ?? '';
  if (NOT_NIGHT.test(name) || !['nightlife', 'entertainment', 'restaurant', 'cafe', 'sports'].includes(p?.category)) return null;
  const hit = NAMED.find(([, re]) => re.test(name));
  if (hit) return { kind: hit[0], from: 'name' };
  return p.category === 'nightlife' ? { kind: 'nightlife', from: 'category' } : null;
}

// 0 = does not suit, 1 = made for it. `reasons` are keys the screen can put into words.
const BASE = {
  morning: { cafe: 1, outdoor: 0.9, tourism: 0.9, culture: 0.85, wellness: 0.6, sports: 0.5, shopping: 0.4 },
  afternoon: { culture: 1, tourism: 0.95, outdoor: 0.9, shopping: 0.8, restaurant: 0.75, wellness: 0.75, cafe: 0.7, entertainment: 0.65, sports: 0.6 },
  evening: { restaurant: 1, entertainment: 0.8, cafe: 0.65, nightlife: 0.6, wellness: 0.35, shopping: 0.35, culture: 0.3 },
  tonight: { nightlife: 0.7, entertainment: 0.4 },
};
export function suits(p, part, { dark = part === 'tonight' } = {}) {
  const m = p?.moments ?? {}; const cat = p?.category; const reasons = [];
  let score = BASE[part]?.[cat] ?? 0;
  if (part === 'morning' && cat === 'restaurant' && m.breakfast) { score = 0.85; reasons.push('breakfast'); }
  if (part === 'evening') {
    if (['outdoor', 'tourism'].includes(cat)) score = dark ? 0 : 0.55; if (cat === 'culture') score = dark ? 0.2 : 0.4; // before sunset only…
    if (m.lit && dark) { score = Math.max(score, 0.7); reasons.push('lit'); } // …unless it is known to be lit
    if (m.view) { score += 0.12; reasons.push('view'); }
    if (m.rooftop || nightKind(p)?.kind === 'rooftop') { score += 0.12; reasons.push('rooftop'); }
    if (m.live_music || nightKind(p)?.kind === 'live_music') { score += 0.1; reasons.push('live_music'); }
  }
  if (KIDS.test(p?.title ?? '') && (part === 'tonight' || (part === 'evening' && dark))) return { score: 0, reasons };
  if (part === 'tonight') {
    if (NOT_NIGHT.test(p?.title ?? '') || (GAMES.test(p?.title ?? '') && !/bowling/i.test(p.title))) return { score: 0, reasons };
    const kind = nightKind(p)?.kind;
    if (kind === 'cinema') score = 0.45; else if (kind) { score = Math.max(score, 0.7); reasons.push(kind); }
    if (cat === 'restaurant' && m.late_food) { score = Math.max(score, 0.75); reasons.push('late_food'); }
    if (m.lit && ['outdoor', 'tourism', 'culture'].includes(cat)) { score = Math.max(score, 0.6); reasons.push('lit'); }
    // The look of a place at night, each only when a source says so.
    for (const [k, w] of [['rooftop', 0.15], ['live_music', 0.15], ['view', 0.12], ['lit', 0.08], ['setting', 0.06]]) if (m[k] && score) { score += w; if (!reasons.includes(k) && k !== 'setting') reasons.push(k); }
  }
  if (Array.isArray(m.best) && m.best.length) score += m.best.includes(part === 'tonight' ? 'night' : part) ? 0.15 : -0.1;
  return { score: Math.max(0, Math.min(1.4, score)), reasons };
}

// Can it be recommended at `when`, for `needMins`? open | closed | unknown (hours not published,
// or published in words we can't read). "Unknown" is told to the person, never hidden.
// `air`: a beach or a mountain has no hours to publish; by day it is simply there.
export const inTheOpen = (p, when, needMins = 45) => isOpenAir(p) && !isDark(when) && !isDark(new Date(when.getTime() + needMins * 60e3));
export function openAt(p, when, needMins = 45) {
  const st = hoursStatus(p?.hours, when);
  if (!st) return { state: 'unknown', closesInMins: null, ...(inTheOpen(p, when, needMins) ? { air: true } : null) };
  if (!st.open) return { state: 'closed', closesInMins: null, opensInMins: st.opensInMins };
  if (st.closesInMins != null && st.closesInMins < needMins) return { state: 'closed', closing: true, closesInMins: st.closesInMins };
  return { state: 'open', closesInMins: st.closesInMins };
}

// A moment inside a part of the day, on the same day as `now`: when "this evening" is judged.
export function insidePart(now, key) {
  const p = PARTS.find((x) => x.key === key); const d = new Date(now); d.setHours(0, 0, 0, 0);
  if (key === 'tonight' && now.getHours() < 5) return new Date(now);
  const at = Math.max(p.from + 60, partOf(now) === key ? mins(now) : 0);
  return new Date(d.getTime() + at * 60e3);
}

// Places for a part of the day, best first, no kind crowding out the rest. Places whose hours
// aren't known come after those known to be open, and only when they are made for that time.
export function placesFor(places, part, { now, limit = 10, perKind = 3, distance = null, boost = null, skip = new Set() } = {}) {
  const when = insidePart(now, part); const dark = isDark(when); const out = [];
  for (const p of places ?? []) {
    if (!p || skip.has(p.id) || ['hotel', 'travel', 'other'].includes(p.category)) continue;
    const s = suits(p, part, { dark }); if (s.score < 0.4) continue;
    const o = openAt(p, when); if (o.state === 'closed') continue;
    if (o.state === 'unknown' && (part !== 'tonight' || s.score < 0.7)) continue;
    const far = distance?.(p) ?? null;
    out.push({ item: p, reasons: s.reasons, open: o, score: s.score * 3 + ((Number(p.rating) || 3.6) - 3.6) * 0.8 + (p.imageUrl ? 0.3 : 0) - (o.air ? 0.2 : o.state === 'unknown' ? 1.2 : 0) - (far == null ? 0 : part === 'evening' ? Math.min(4, far / 1500) : Math.min(2, far / 6000)) + (boost?.(p) ?? 0), distM: far });
  }
  out.sort((a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id)));
  // The evening is "Around you": the good ones close by, and shown nearest first.
  const near = (a) => (part === 'evening' && distance ? a.sort((x, y) => (x.distM ?? 1e9) - (y.distM ?? 1e9)) : a);
  const n = {}; return near(out.filter((x) => { const k = x.item.category === 'nightlife' ? nightKind(x.item)?.kind ?? 'nightlife' : x.item.category; n[k] = (n[k] ?? 0) + 1; return n[k] <= perKind; }).slice(0, limit));
}

// The headings for now and what follows: this part of the day, then the next one.
export function dayAhead(places, { now, limit = 8, distance = null, boost = null } = {}) {
  const first = partOf(now); const a = placesFor(places, first, { now, limit, distance, boost }); const out = a.length > 1 ? [{ part: first, now: true, picks: a }] : [];
  const next = partAfter(first); if (next === 'morning') return out; // tomorrow is another day
  const b = placesFor(places, next, { now, limit, distance, boost, skip: new Set(a.map((x) => x.item.id)) });
  return b.length > 1 ? [...out, { part: next, now: false, picks: b }] : out;
}
