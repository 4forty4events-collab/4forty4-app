// What can honestly be said about an event right now. Pure: no React, no clock of its own.
//
// Every status needs a fact behind it. If the fact is missing, the status is not shown:
//   live       started, and a known end time hasn't passed. No end time, no LIVE.
//   soon       starts within 3 hours
//   today      later today, in the event's own time zone
//   upcoming   a later day
//   ended      past its end, or 12 hours past its start when no end is known
//   cancelled, postponed   only when the event row says so
//   soldOut    only when the row says sold_out (from the source page), until it ends
// justAdded is separate: listed within the last 3 days and still to come.
//
// Exclusive, few spots left and sold out need a real allocation. Only Drops have one.
const HOUR = 3600e3;
const OFFSET_H = { DZ: 1, ZW: 2 }; // neither country changes its clocks

const dayNumber = (ms, market) => Math.floor((ms + (OFFSET_H[market] ?? 0) * HOUR) / (24 * HOUR));

export function eventStatus(ev, now = Date.now()) {
  if (ev?.status === 'cancelled' || ev?.status === 'postponed') return { id: ev.status };
  const start = ev?.startTime ? new Date(ev.startTime).getTime() : NaN;
  if (!Number.isFinite(start)) return null;
  const end = ev.endTime ? new Date(ev.endTime).getTime() : null;
  if (end != null ? now >= end : now >= start + 12 * HOUR) return { id: 'ended' };
  if (ev.status === 'sold_out') return { id: 'soldOut' };
  if (now >= start) return end != null ? { id: 'live', until: ev.endTime } : { id: 'started' };
  const mins = Math.ceil((start - now) / 60e3);
  if (mins <= 180) return { id: 'soon', mins };
  const days = dayNumber(start, ev.market) - dayNumber(now, ev.market);
  return days === 0 ? { id: 'today' } : { id: 'upcoming', days };
}

// Where an event is, honestly. A trip (2+ days) is not "near" you just because its
// organiser's office is: no distance is shown for trips, the venue is the organiser
// ("with Nboujiw"), and a destination appears only when the source page stated it (rows
// written by the ingester carry the page's town in city; hand-entered rows only carry the
// column default, which is not a claim about the trip).
export function eventPlace(ev) {
  const trip = (ev?.durationDays ?? 1) >= 2;
  const destination = trip && ev?.sourceUrl && ev?.eventCity ? ev.eventCity : null;
  return { trip, destination, organiser: ev?.venueName ?? null, showDistance: !trip };
}

// The "where" words for an event. t is the locale's translate function.
export function eventWhere(ev, t) {
  const { trip, destination, organiser } = eventPlace(ev);
  if (!trip) return organiser;
  if (destination && organiser) return t('place.tripWhere', { city: destination, venue: organiser });
  if (destination) return destination;
  return organiser ? t('place.withOrganiser', { venue: organiser }) : null;
}

export function isJustAdded(ev, now = Date.now()) {
  const added = ev?.createdAt ? new Date(ev.createdAt).getTime() : NaN;
  const start = ev?.startTime ? new Date(ev.startTime).getTime() : NaN;
  return Number.isFinite(added) && now - added >= 0 && now - added <= 72 * HOUR && start > now;
}

export function dropStatus(drop, now = Date.now()) {
  if (!drop) return null;
  const left = Math.max(0, drop.allocation - drop.claimedCount);
  if (drop.status === 'sold_out' || left === 0) return { id: 'soldOut' };
  if (drop.status === 'ended' || (drop.endsAt && now > new Date(drop.endsAt).getTime())) return { id: 'ended' };
  if (now < new Date(drop.dropAt).getTime()) return { id: 'exclusive' };
  return left <= Math.max(1, Math.floor(drop.allocation * 0.2)) ? { id: 'fewLeft', left } : { id: 'exclusive', left };
}

// Local calendar parts for the date slab, in the event's own time zone.
export function eventDateParts(iso, market, locale = 'en-GB') {
  const d = new Date(new Date(iso).getTime() + (OFFSET_H[market] ?? 0) * HOUR);
  const f = (o) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...o }).format(d);
  return {
    day: String(d.getUTCDate()),
    month: f({ month: 'short' }).replace('.', ''),
    weekday: f({ weekday: 'short' }).replace('.', ''),
    long: f({ weekday: 'long', day: 'numeric', month: 'long' }),
    time: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
    key: String(dayNumber(new Date(iso).getTime(), market)),
  };
}
