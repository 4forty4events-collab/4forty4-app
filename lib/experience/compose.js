// The whole of Discover decided at once. Pure: the clock, the day's seed and what this device has
// already been shown all come in from outside.
//
// Each shelf used to ask the catalogue for its own list, always "the most popular first". None knew
// what the others showed and nothing changed from one day to the next, so ten places came twice on
// one screen and 97% of it was the same tomorrow. Here every place gets one spot at most, and:
//   1. it needs a reason to be there (signals.js) and must clear the section's bar;
//   2. order within the bar mixes quality, evidence, the person's own taste and the time of day;
//   3. places of comparable worth take turns by day; a worse one never jumps in for the change;
//   4. what was shown lately and left alone steps back, what was opened lately steps back further;
//   5. neighbours differ: no kind of place fills a section.
import { suits, partOf, openAt, sunsetMins, isDark, nightKind, insidePart } from '../time/dayParts';
import { tasteFit } from '../taste/taste';
import { haversineM } from '../geo';
import { signalsOf, evidence, AVERAGE } from './signals';

// Same day and same place, same number; another day, another order. 0..1
export function turn(seed, id) { let h = 2166136261; const s = `${seed}:${id}`; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return ((h >>> 0) % 10000) / 10000; }
const TURN = 0.7; const NEAR_KM = 60; const TRIP_KM = 45;
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayNo = (k) => Math.round(Date.parse(`${k}T00:00:00Z`) / 864e5);

// seen: { id: ['2026-12-30', …] } days it was on this screen; opened: { id: '2026-12-29' }
export function tired(id, { seen, opened, today }) {
  const t = dayNo(today); const days = (seen?.[id] ?? []).filter((d) => d !== today && t - dayNo(d) <= 10 && t - dayNo(d) > 0);
  const last = days.length ? Math.min(...days.map((d) => t - dayNo(d))) : null; const o = opened?.[id] && opened[id] !== today ? t - dayNo(opened[id]) : null;
  return Math.min(1.6, (last == null ? 0 : 0.25 * Math.min(3, days.length) + (last <= 1 ? 0.65 : last <= 3 ? 0.35 : 0.1)) + (o != null && o <= 14 ? 0.5 : 0));
}

// `steady`: how much of the turning applies. A practical list moves less than a shelf of ideas.
function scorer({ now, taste, seen, opened, seed, centre, steady = 1 }) {
  const today = dayKey(now); const part = partOf(now); const dark = isDark(now);
  const km = (p) => (centre && p.latitude != null ? haversineM(centre, { lat: p.latitude, lng: p.longitude }) / 1000 : null);
  const base = (p) => { const s = signalsOf(p); return ((s.q ?? AVERAGE - 0.1) - AVERAGE) * 2.4 + evidence(s) + (p.imageUrl ? 0.35 : 0); };
  const score = (p, { time = 0.3, near = 0 } = {}) => base(p) + time * Math.min(1, suits(p, part, { dark }).score) + 0.8 * tasteFit(taste, p.category) + steady * (TURN * turn(`${seed}|${today}`, p.id) - tired(p.id, { seen, opened, today })) - near * Math.min(1, (km(p) ?? 0) / 20);
  return { score, base, km };
}
// Best first, but never two of a kind in a row nor more than `per` in all.
function pickDiverse(rows, n, per, key = (r) => signalsOf(r.item).group) {
  const out = []; const c = {}; const left = [...rows]; while (out.length < n && left.length) { const prev = out.length ? key(out[out.length - 1]) : null; let i = left.findIndex((r) => key(r) !== prev && (c[key(r)] ?? 0) < per); if (i < 0) i = left.findIndex((r) => (c[key(r)] ?? 0) < per); if (i < 0) break; const [r] = left.splice(i, 1); c[key(r)] = (c[key(r)] ?? 0) + 1; out.push(r); } return out;
}
const byScore = (a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id));

// ---- Tonight: places open tonight by their published hours. Practical, nothing else. ----------
const NIGHT_KINDS = { nightlife: 1, restaurant: 0.75, entertainment: 0.7, sports: 0.5, cafe: 0.3 };
export function tonightAt(now) { const h = now.getHours(); if (h >= 20 || h < 5) return new Date(now); const d = new Date(now); d.setHours(20, 0, 0, 0); return d; }
export function tonight(places, { now, skip = new Set(), limit = 8, ...ctx }) {
  const when = tonightAt(now); const { score, km } = scorer({ now: when, ...ctx, steady: 0.4 }); const open = []; const unsure = [];
  for (const p of places) {
    const s = signalsOf(p); const w = NIGHT_KINDS[p.category]; if (!w || skip.has(p.id) || s.unfit || (s.traits.has.kids && s.night?.kind !== 'bowling')) continue; const d = km(p); if (d != null && d > 35) continue;
    const o = openAt(p, when, 60); if (o.state === 'closed') continue;
    if (o.state === 'unknown') { if (s.night && s.night.from !== 'category' && s.night.kind !== 'cinema') unsure.push({ item: p, open: o, reasons: s.reasons, score: score(p, { time: 0, near: 0.4 }), km: d }); continue; }
    if (!s.known || (s.q != null && s.q < 4.05)) continue;
    const left = o.closesInMins ?? 600; const late = when.getHours() * 60 + when.getMinutes() + left >= 23 * 60 || when.getHours() < 5; if (p.category === 'cafe' && !late) continue;
    const nowOpen = openAt(p, now, 1).state === 'open';
    open.push({ item: p, open: { ...o, at: when }, nowOpen, reasons: s.reasons, km: d, score: score(p, { time: 0, near: 0.5 }) + (p.category === 'nightlife' && s.night?.from === 'category' ? 0.3 : w) + (s.night && s.night.from !== 'category' ? 0.7 : 0) + (late ? 0.35 : 0) - (s.traits.fast ? 0.9 : 0) });
  }
  const slow = open.filter((r) => !signalsOf(r.item).traits.fast); const pick = slow.length >= 2 ? slow : open; // quick food only when there is little else
  const kind = (r) => (r.item.category === 'nightlife' ? 'night' : signalsOf(r.item).traits.fast ? 'quick' : signalsOf(r.item).group);
  return { when, open: pickDiverse(pick.sort(byScore), limit, 3, kind), unsure: unsure.sort(byScore).slice(0, 3), total: open.length };
}

// ---- The screen ------------------------------------------------------------------------------
const IN = (...c) => (p) => c.includes(p.category);
// Each shelf: what belongs, the bar to clear, how many. Order is who chooses first.
const SHELVES = [
  { key: 'outdoor', of: (p, s) => p.category === 'outdoor' && !s.traits.has.kids, n: 8, per: 3, look: true },
  { key: 'culture', of: (p, s) => ['culture', 'tourism'].includes(p.category) && !s.traits.has.nature, n: 8, per: 3, look: true },
  { key: 'fun', of: (p, s) => ['entertainment', 'sports'].includes(p.category) || s.lively, n: 8, per: 4, look: true },
  { key: 'tables', of: IN('restaurant', 'cafe'), n: 8, per: 5 },
  { key: 'gems', of: (p, s) => s.reasons.some((r) => r.k === 'little_known') && p.category !== 'hotel', n: 8, per: 2 },
];
export function composeHome({ places = [], events = [], now, centre = null, located = false, taste = null, seen = {}, opened = {}, seed = '', known = [], skip = [] }) {
  const ctx = { taste, seen, opened, seed, centre }; const { score, km } = scorer({ now, ...ctx }); const used = new Set(); const mine = new Set([...known, ...skip]); const take = (rows) => { rows.forEach((r) => used.add(r.item.id)); return rows; }; const part = partOf(now);
  const look = (r) => { const s = signalsOf(r.item); return s.reasons.find((x) => x.how !== 'rating')?.k ?? s.group; }; const row = (p, o) => ({ item: p, reasons: signalsOf(p).reasons, km: km(p), score: score(p, o) });
  const fit = places.filter((p) => { const s = signalsOf(p); return !s.unfit && s.known && s.reasons.length && (s.q == null || s.q >= 4.05); }); const near = fit.filter((p) => (km(p) ?? 0) <= NEAR_KM); const far = fit.filter((p) => (km(p) ?? 0) > TRIP_KM);

  // From the late afternoon, Tonight chooses first: a place open tonight is worth more there than as an idea.
  const late = now.getHours() >= 17 || now.getHours() < 5; const evening = (skipped) => { const n = tonight(places, { now, skip: skipped, ...ctx }); take(n.open); take(n.unsure); return n; }; const first = late ? evening(new Set()) : null;

  // 1. Your next idea: worth going to, whenever; not a list of what is close or open.
  const idea = near.filter((p) => { const s = signalsOf(p); return p.imageUrl && !used.has(p.id) && (s.special || (s.q ?? 0) >= 4.45) && !mine.has(p.id) && !s.traits.fast && !(s.traits.has.kids && !tasteFit(taste, p.category)); }).map((p) => { const r = row(p, { time: 0.35 }); return { ...r, score: r.score + (signalsOf(p).special ? 0.5 : 0) }; });
  const today = events.filter((e) => e.imageUrl).slice(0, 1).map((e) => ({ item: e, reasons: [{ k: 'today', how: 'event' }], km: null, score: 9 }));
  const trip = far.filter((p) => p.imageUrl && signalsOf(p).reasons.some((r) => r.how === 'source') && !mine.has(p.id)).map((p) => ({ ...row(p, { time: 0 }), reasons: [...signalsOf(p).reasons.slice(0, 1), { k: 'trip', how: 'distance' }] })).sort(byScore).slice(0, 1);
  // A view is best before the light goes: said while there is still time to get there.
  const sunset = sunsetMins(now, centre ?? undefined); const clock = now.getHours() * 60 + now.getMinutes(); const golden = clock >= 720 && clock < sunset - 40;
  const lit = (r) => (golden && r.reasons.some((x) => ['view', 'sea', 'rooftop'].includes(x.k)) && ['outdoor', 'tourism'].includes(r.item.category) ? { ...r, reasons: [r.reasons[0], { k: 'sunset', how: 'sun' }, ...r.reasons.slice(1)] } : r);
  const ideas = take([...today, ...pickDiverse(idea.sort(byScore), 5 - today.length - trip.length, 1), ...trip].map(lit));

  // 2. Before the evening, what suits the hour now. 3. Tonight: only what is open tonight.
  const day = ['morning', 'afternoon'].includes(part) ? take(pickDiverse(near.filter((p) => !used.has(p.id) && signalsOf(p).reasons.length && openAt(p, now, 45).state === 'open' && suits(p, part, { dark: false }).score >= 0.6).map((p) => ({ ...row(p, { time: 0.8, near: located ? 1 : 0.3 }), open: openAt(p, now, 45) })).sort(byScore), 8, 3)) : [];
  const night = first ?? evening(used);

  // 4. Close by is a list of its own, and says so. Only with the person's location.
  const around = located ? take(near.filter((p) => !used.has(p.id) && (km(p) ?? 99) <= 4 && signalsOf(p).reasons.length).sort((a, b) => km(a) - km(b)).slice(0, 8).map((p) => row(p))) : [];
  const foryou = taste ? take(near.filter((p) => !used.has(p.id) && !mine.has(p.id) && taste.top.includes(p.category) && signalsOf(p).reasons.length).map((p) => row(p)).sort(byScore).slice(0, 8)) : [];
  const shelves = SHELVES.map((d) => ({ key: d.key, rows: take(pickDiverse(near.filter((p) => !used.has(p.id) && signalsOf(p).reasons.length && !(d.key !== 'fun' && signalsOf(p).traits.fast) && d.of(p, signalsOf(p))).map((p) => row(p)).sort(byScore), d.n, d.per, d.look ? look : undefined)) })).filter((s) => s.rows.length >= 3);
  return { part, ideas, night, day, around, foryou, shelves, used, sunset };
}
export { insidePart, nightKind };
