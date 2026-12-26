// Organised outings: an event somebody takes you to. Pure. The facts are the organiser's own
// (events.trip, read from their post or page); what they didn't say is listed as not stated.
import { eventBucket, eventDays, eventStatus, eventTown } from './status';

export const isExcursion = (e) => !!e?.destination || e?.rawCategory === 'tourism' || !!(e?.trip?.departure_place || e?.trip?.circuit || e?.trip?.activities?.length) || (eventDays(e) >= 2 && e?.rawCategory === 'outdoor');
export const ACTIVITIES = ['hike', 'snow', 'camp', 'oasis', 'beach', 'water', 'kayak', 'boat', 'culture', 'climb', 'paraglide', 'bike', 'quad', 'camel'];

const OFFSET_H = { DZ: 1, ZW: 2 };
const dayOf = (ms, m) => Math.floor((ms + (OFFSET_H[m] ?? 0) * 3600e3) / 864e5);
// Algeria's weekend is Friday and Saturday. An outing counts when it touches one of the two.
export function onWeekend(e, now) {
  const today = dayOf(now, e.market); const wd = (today + 4) % 7; // 0 Sunday … 5 Friday, 6 Saturday
  const fri = wd === 6 ? today - 1 : today + (5 - wd); const a = dayOf(Date.parse(e.startTime), e.market); return a <= fri + 1 && a + eventDays(e) - 1 >= fri && a + eventDays(e) - 1 >= today;
}
export const isOpen = (e) => !['cancelled', 'postponed', 'sold_out'].includes(e.status);

export const EMPTY = { when: 'any', place: null, activity: null, difficulty: null, budget: null, organiser: null, distance: null, length: null, open: false };
export const TESTS = {
  when: (e, v, now) => v === 'any' || (v === 'weekend' ? onWeekend(e, now) : dayOf(Date.parse(e.startTime), e.market) - dayOf(now, e.market) < Number(v)),
  place: (e, v) => eventTown(e) === v,
  activity: (e, v) => !!e.trip?.activities?.includes(v),
  difficulty: (e, v) => e.trip?.difficulty === v,
  budget: (e, v) => e.price != null && Number(e.price) <= v, // a price nobody stated can't be said to fit a budget
  organiser: (e, v) => e.organiserId === v,
  distance: (e, v) => e.trip?.distance_km != null && Number(e.trip.distance_km) <= v,
  length: (e, v) => (v === 'day' ? eventDays(e) === 1 : eventDays(e) >= 2),
  open: (e, v) => !v || isOpen(e),
};
export function filterExcursions(events, f, now = Date.now()) {
  return events.filter((e) => eventBucket(e, now) && isExcursion(e) && Object.entries(f).every(([k, v]) => v == null || TESTS[k](e, v, now)));
}
// Only choices that lead somewhere: each option with how many outings it leaves, given the rest.
export function optionsFor(events, f, key, values, now = Date.now()) {
  const rest = filterExcursions(events, { ...f, [key]: EMPTY[key] }, now); return values.map((v) => ({ value: v, n: rest.filter((e) => TESTS[key](e, v, now)).length })).filter((o) => o.n);
}
export function choices(events, now = Date.now()) {
  const list = events.filter((e) => eventBucket(e, now) && isExcursion(e)); const tally = (fn) => { const n = new Map(); list.forEach((e) => [fn(e)].flat().filter(Boolean).forEach((k) => n.set(k, (n.get(k) ?? 0) + 1))); return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => k); };
  const names = new Map(list.filter((e) => e.organiserId && e.organiserName).map((e) => [e.organiserId, e.organiserName]));
  return { place: tally(eventTown).slice(0, 14), activity: ACTIVITIES.filter((a) => list.some((e) => e.trip?.activities?.includes(a))), organiser: tally((e) => (names.has(e.organiserId) ? e.organiserId : null)).slice(0, 14), names };
}

// What a careful person would still ask the organiser. Only things that apply to this outing.
export function notStated(e) {
  const t = e.trip ?? {}; const out = [];
  if (e.price == null) out.push('price'); if (!t.departure_place) out.push('departure'); if (e.startTimeKnown === false) out.push('time'); if (!t.return_time && eventDays(e) === 1) out.push('return');
  if (!t.included?.length) out.push('included'); if (t.activities?.some((a) => ['hike', 'snow', 'climb', 'bike', 'kayak'].includes(a)) && !t.difficulty) out.push('difficulty');
  if (t.capacity == null) out.push('places'); return out;
}
// How sure Purday is, in one word: the organiser's own page or post, checked again since or not;
// somebody else's listing; or entered by hand.
export function standing(e) {
  if (e.sourceKind === 'organiser') return /instagram\.com|facebook\.com/i.test(e.sourceUrl ?? '') ? 'post' : e.lastVerifiedAt ? 'organiser' : 'organiserOnce';
  return e.sourceUrl ? 'other' : 'manual';
}
export { eventStatus };
