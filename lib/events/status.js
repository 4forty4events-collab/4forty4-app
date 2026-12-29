// What can honestly be said about an event right now. Pure: no React, no clock of its own.
//
// Every status needs a fact behind it. If the fact is missing, the status is not shown:
//   live       started, single occasion, and a known end time hasn't passed
//   ongoing    an event of 2+ days (stated duration, or start and end) that is running:
//              "day 2 of 3". It stays visible until its last day is over.
//   started    started, but nobody said when it ends
//   soon       starts within 3 hours (only when the start time is known)
//   today      later today, in the event's own time zone
//   upcoming   a later day
//   ended      past its end. When no end is known: 12 hours past its start, or the end of
//              its day when only the date is known.
//   cancelled, postponed   only when the event row says so
//   soldOut    only when the row says sold_out (from the source page), until it ends
//   undated    no start date: it can't be placed on any calendar, so it is never listed
// justAdded is separate: listed within the last 3 days and still to come.
//
// The database applies the same end rule (events.visible_until, migration 20261226100000),
// so a list and a page can't disagree about whether an event is over.
//
// Exclusive, few spots left and sold out need a real allocation. Only Exclusives have one.
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const OFFSET_H = { DZ: 1, ZW: 2 }; // neither country changes its clocks

const dayNumber = (ms, market) => Math.floor((ms + (OFFSET_H[market] ?? 0) * HOUR) / DAY);
const dayStart = (n, market) => n * DAY - (OFFSET_H[market] ?? 0) * HOUR;
const ms = (iso) => { const v = iso ? new Date(iso).getTime() : NaN; return Number.isFinite(v) ? v : null; };

// Calendar days the event covers, first and last included. A single night that runs past
// midnight is one occasion, not two days: it takes 36 h or a stated duration to be multi-day.
export function eventDays(ev) {
  const start = ms(ev?.startTime); const end = ms(ev?.endTime);
  if (start != null && end != null) return end - start >= 36 * HOUR ? dayNumber(end - 1, ev.market) - dayNumber(start, ev.market) + 1 : 1;
  return Math.max(1, ev?.durationDays ?? 1);
}

// When it is over (ms), or null when it has no date.
export function eventEnd(ev) {
  const start = ms(ev?.startTime);
  if (start == null) return null;
  const end = ms(ev.endTime);
  if (end != null) return end;
  const days = eventDays(ev);
  if (days >= 2 || ev.startTimeKnown === false) return dayStart(dayNumber(start, ev.market) + days, ev.market);
  return start + 12 * HOUR;
}

export function eventStatus(ev, now = Date.now()) {
  if (ev?.status === 'cancelled' || ev?.status === 'postponed') return { id: ev.status };
  const start = ms(ev?.startTime);
  if (start == null) return null;
  const end = eventEnd(ev);
  if (now >= end) return { id: 'ended' };
  if (ev.status === 'sold_out') return { id: 'soldOut' };
  const today = dayNumber(now, ev.market); const first = dayNumber(start, ev.market);
  const days = eventDays(ev);
  if (now >= start) {
    if (days >= 2) return { id: 'ongoing', day: today - first + 1, days, until: new Date(end).toISOString() };
    if (ev.startTimeKnown === false) return { id: 'today' };
    return ev.endTime ? { id: 'live', until: ev.endTime } : { id: 'started' };
  }
  const mins = Math.ceil((start - now) / 60e3);
  if (mins <= 180 && ev.startTimeKnown !== false) return { id: 'soon', mins };
  return first === today ? { id: 'today' } : { id: 'upcoming', days: first - today };
}

export const isRunning = (status) => status?.id === 'live' || status?.id === 'ongoing';

// Which part of the programme an event belongs to. Cancelled and postponed events keep their
// date section (people looking for them must find out), and are never "on now".
export function eventBucket(ev, now = Date.now()) {
  const start = ms(ev?.startTime);
  if (start == null || now >= eventEnd(ev)) return null;
  const s = eventStatus(ev, now);
  if (isRunning(s) || s.id === 'started') return 'now';
  const ahead = dayNumber(start, ev.market) - dayNumber(now, ev.market);
  if (ahead <= 0) return 'today';
  return ahead < 7 ? 'week' : 'later';
}

// Why an event is not in the public programme, for the people who manage it. null = listed.
export function hiddenReason(ev, now = Date.now()) {
  if (ms(ev?.startTime) == null) return 'noDate';
  if (now >= eventEnd(ev)) return 'ended';
  return null;
}

// Where an event is, honestly. A trip (2+ days) is not "near" you just because its
// organiser's office is: no distance is shown for trips, the venue is the organiser
// ("with Nboujiw"), and a destination appears only when the source page stated it (rows
// written by the ingester carry the page's town in city; hand-entered rows only carry the
// column default, which is not a claim about the trip).
// A festival or an exhibition over several days is not a trip either: it stays where it is.
const STAYS = ['festival', 'music_event', 'sports', 'culture', 'cinema', 'nightlife', 'entertainment'];
export function eventPlace(ev) {
  const trip = eventDays(ev) >= 2 && !(STAYS.includes(ev?.rawCategory ?? ev?.category) && !ev?.destination && ev?.sourceUrl);
  // A stated destination always counts; the row's city only when a source page wrote it.
  const destination = ev?.destination || (trip && ev?.sourceUrl && ev?.eventCity ? ev.eventCity : null);
  return { trip, destination, organiser: ev?.venueName ?? null, showDistance: !trip };
}

// The town an event is in, or goes to: only when its source page said so. A hand-entered row's
// city is the column default, which is not a claim.
export const eventTown = (ev) => ev?.destination || (ev?.sourceUrl && ev?.eventCity) || null;

// Its source page stopped giving this date, three readings in a row (lib/events/schedule.js).
export const dateUnsure = (ev) => (ev?.sourceMisses ?? 0) >= 3;

// The "where" words for an event. t is the locale's translate function.
const townWords = (town, t) => (town === 'Algiers' ? t('pp.cityDZ') || town : town);
export function eventWhere(ev, t) {
  const { trip, destination, organiser } = eventPlace(ev);
  if (!trip) {
    const town = destination ?? eventTown(ev); // "Salle Ibn Khaldoun, Alger" already says it
    return town && !String(organiser ?? '').toLowerCase().includes(town === 'Algiers' ? 'alger' : town.toLowerCase()) ? [organiser, townWords(town, t)].filter(Boolean).join(' · ') : organiser;
  }
  if (destination && organiser) return t('place.tripWhere', { city: townWords(destination, t), venue: organiser });
  if (destination) return townWords(destination, t);
  return organiser ? t('place.withOrganiser', { venue: organiser }) : null;
}

export function isJustAdded(ev, now = Date.now()) {
  if (ev?.status === 'cancelled' || ev?.status === 'postponed') return false;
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

// When it is, in words, never more precise than what is known: a multi-day event is a range,
// a date without a time shows no time.
export function eventWhen(ev, locale) {
  if (!ev?.startTime) return null;
  const p = eventDateParts(ev.startTime, ev.market, locale);
  const days = eventDays(ev);
  const time = ev.startTimeKnown === false ? null : p.time;
  if (days >= 2) {
    const last = eventDateParts(new Date(new Date(ev.startTime).getTime() + (days - 1) * DAY).toISOString(), ev.market, locale);
    return `${p.long} – ${last.long}${time ? `, ${time}` : ''}`;
  }
  const end = ev.endTime && time ? eventDateParts(ev.endTime, ev.market, locale).time : null;
  return `${p.long}${time ? `, ${time}${end ? `–${end}` : ''}` : ''}`;
}

// The calendar days an event covers, as YYYY-MM-DD, for an outing started from it.
export function eventDates(ev) {
  const start = ms(ev?.startTime); if (start == null) return { startDate: null, endDate: null };
  const n = dayNumber(start, ev.market); const ymd = (d) => new Date(d * DAY).toISOString().slice(0, 10);
  return { startDate: ymd(n), endDate: eventDays(ev) >= 2 ? ymd(n + eventDays(ev) - 1) : null };
}
