// Tonight's events: those whose start time is published and falls this evening. Pure.
import { marketNow } from '../live/venueHours';
import { clockAt } from '../moment/moment';
const wall = (e) => marketNow(e.market, new Date(e.startTime));
export function eventsTonight(events, now) {
  return (events ?? []).filter((e) => {
    if (!e.startTime || e.startTimeKnown === false || e.status === 'cancelled') return false; const s = wall(e);
    return s.toDateString() === now.toDateString() && s.getHours() >= 17 && s.getTime() > now.getTime() - 60 * 60e3;
  }).slice(0, 3);
}
export const eventClock = (e) => clockAt(wall(e));
