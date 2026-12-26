// What the Feed says is happening: dated things only, each once, nothing over, called off or
// uncertain. Pure. Places belong to Discover; the Feed is about what has a when.
import { dateUnsure, eventBucket, eventDays, eventEnd, eventTown, isJustAdded } from './status';
import { isExcursion, isOpen } from './excursions';

export function happening(events, { now = Date.now(), home = 'Algiers', taste = null, limits = { now: 3, trips: 4, week: 4, added: 3 } } = {}) {
  const ok = (events ?? []).filter((e) => eventBucket(e, now) && isOpen(e) && !dateUnsure(e)); const used = new Set();
  const fit = (e) => (e.isFeatured ? 2 : 0) + (eventTown(e) === home || (isExcursion(e) && /alger/i.test(e.trip?.departure_place ?? '')) ? 1 : 0) + (taste?.includes(e.category) ? 0.5 : 0);
  // the same series or trip listed on several dates shows once: its soonest
  const name = (e) => `${e.title}`.toLowerCase().replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
  const take = (list, n) => { const out = []; const names = new Set(); for (const e of list) { if (used.has(e.id) || names.has(name(e))) continue; names.add(name(e)); used.add(e.id); out.push(e); if (out.length >= n) break; } return out; };
  const day = (e) => Math.floor(Date.parse(e.startTime) / 864e5); const soon = (a, b) => day(a) - day(b) || fit(b) - fit(a) || Date.parse(a.startTime) - Date.parse(b.startTime);
  const now_ = take(ok.filter((e) => eventBucket(e, now) === 'now' && !(isExcursion(e) && eventDays(e) > 1)).sort((a, b) => (eventDays(a) > 7) - (eventDays(b) > 7) || eventEnd(a) - eventEnd(b)), limits.now);
  const ahead = ok.filter((e) => eventBucket(e, now) !== 'now').sort(soon); // a trip that has left can't be joined
  const trips = take(ahead.filter(isExcursion), limits.trips); const week = take(ahead.filter((e) => !isExcursion(e) && ['today', 'week'].includes(eventBucket(e, now))), limits.week);
  const added = take(ahead.filter((e) => isJustAdded(e, now)), limits.added);
  return [['now', now_], ['week', week], ['trips', trips], ['added', added]].filter(([, l]) => l.length).map(([key, items]) => ({ key, items }));
}
