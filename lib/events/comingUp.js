// The few events worth a place on the first screen. Pure.
// Order: what starts within a week in the home town, what starts within a week elsewhere,
// what comes later, then what is already running (ending soonest first). No more than two of
// the same kind in the same town, so six trips to one oasis don't push out a concert.
import { eventBucket, eventDays, eventEnd, eventTown, dateUnsure } from './status';

export function comingUp(events, { home, now = Date.now(), limit = 5 }) {
  const rank = (e) => { const b = eventBucket(e, now); if (b === 'now') return eventDays(e) > 1 ? 3 : 0; if (b === 'later') return 2; return eventTown(e) === home || eventTown(e) == null ? 0 : 1; };
  const at = (e, r) => (r === 3 ? eventEnd(e) : Date.parse(e.startTime));
  const seen = {}; const out = [];
  const list = events.filter((e) => eventBucket(e, now) && !['cancelled', 'postponed'].includes(e.status) && !dateUnsure(e)).map((e) => ({ e, r: rank(e) })).sort((a, b) => a.r - b.r || at(a.e, a.r) - at(b.e, b.r));
  for (const { e } of list) {
    const k = `${e.rawCategory}|${eventTown(e)}`; if ((seen[k] ?? 0) >= 2) continue;
    seen[k] = (seen[k] ?? 0) + 1; out.push(e); if (out.length >= limit) break;
  }
  return out;
}
