// Events a page announces about itself, read from its schema.org JSON-LD. Pure.
//
// Only what the page states is kept (Design Bible: nothing displayed may be fabricated):
//   - an Event needs a name and a startDate WITH a time of day; a date alone is not
//     enough to list something under "tonight", so it is dropped rather than guessed;
//   - a time with no UTC offset is the venue's local time (Algiers is UTC+1 all year);
//   - eventStatus Cancelled/Postponed/Rescheduled is carried; anything else is scheduled;
//   - price only from an Offer with a numeric price; currency only when stated.
// Past events (ended, or started more than 12 h ago with no end) are dropped.

const EVENT_TYPES = /(^|\/)(Event|MusicEvent|TheaterEvent|Festival|ComedyEvent|DanceEvent|ExhibitionEvent|ScreeningEvent|SocialEvent|EducationEvent|LiteraryEvent|FoodEvent|SportsEvent|ChildrensEvent|BusinessEvent|VisualArtsEvent|SaleEvent|CourseInstance)$/;
const OFFSET_H = { DZ: 1, ZW: 2 };

function blocks(html) {
  const out = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of String(html ?? '').matchAll(re)) {
    try { out.push(JSON.parse(m[1].trim())); } catch { /* a broken block is skipped, not repaired */ }
  }
  return out;
}

function flatten(node, acc = []) {
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, acc)); return acc; }
  if (!node || typeof node !== 'object') return acc;
  acc.push(node);
  if (node['@graph']) flatten(node['@graph'], acc);
  if (node.itemListElement) flatten(node.itemListElement, acc);
  if (node.item && typeof node.item === 'object') flatten(node.item, acc);
  if (node.subEvent) flatten(node.subEvent, acc);
  return acc;
}

const isEvent = (n) => [].concat(n['@type'] ?? []).some((t) => EVENT_TYPES.test(String(t)));
const text = (v) => {
  const s = Array.isArray(v) ? v[0] : v;
  if (s && typeof s === 'object') return text(s['@value'] ?? s.name ?? s.url ?? null);
  return s == null ? null : String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || null;
};

// "2026-12-31T20:30", "2026-12-31T20:30:00+01:00", "2026-12-31 20:30" -> ISO UTC, or null
// when there is no time of day.
export function parseStart(value, market = 'DZ') {
  const s = text(value);
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec = '0', tz] = m;
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec);
  if (!tz) ms -= (OFFSET_H[market] ?? 0) * 3600e3;
  else if (tz !== 'Z') {
    const sign = tz[0] === '-' ? -1 : 1;
    const [oh, om] = tz.slice(1).replace(':', '').match(/(\d{2})(\d{2})/).slice(1);
    ms -= sign * (+oh * 60 + +om) * 60e3;
  }
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function status(v) {
  const s = String(text(v) ?? '');
  if (/Cancel/i.test(s)) return 'cancelled';
  if (/Postpon|Reschedul/i.test(s)) return 'postponed';
  return 'scheduled';
}

function price(offers) {
  const list = [].concat(offers ?? []).filter((o) => o && typeof o === 'object');
  for (const o of list) {
    const p = Number(String(o.price ?? o.lowPrice ?? '').replace(',', '.'));
    if (Number.isFinite(p) && String(o.price ?? o.lowPrice ?? '').trim() !== '') {
      return { price: p, currency: text(o.priceCurrency), isFree: p === 0 };
    }
  }
  return { price: null, currency: null, isFree: null };
}

// SoldOut only when every stated offer says so; no offers = unknown (false).
function soldOut(offers) {
  const list = [].concat(offers ?? []).filter((o) => o && typeof o === 'object');
  return list.length > 0 && list.every((o) => /SoldOut/i.test(String(text(o.availability) ?? '')));
}

// The place the page names for the event (town), not the venue that lists it.
function locality(loc) {
  const l = [].concat(loc ?? [])[0];
  if (!l) return null;
  if (typeof l === 'string') return text(l);
  const a = l.address;
  return (a && typeof a === 'object' ? text(a.addressLocality) : null) || (typeof a === 'string' ? text(a) : null) || text(l.name);
}

// The place's own name, when the page gives one apart from the town.
function venueName(loc) {
  const l = [].concat(loc ?? [])[0]; const n = l && typeof l === 'object' ? text(l.name) : null;
  return n && n !== locality(loc) ? n : null;
}

// Departure/start times the page's own text states ("Départ d'Alger à 23h", "start 20:30"),
// as local HH:MM. Used to catch a page that contradicts its own structured startDate.
export function statedStartTimes(description) {
  const out = new Set();
  // the time must be introduced as one ("à 23h", "at 20:30", "dès 19h"), so "Jour 08 :" is not
  const re = /(d[ée]part|departure|d[ée]but|start|ouverture des portes|doors)[^.\n]{0,40}?\s(?:à|a|at|dès|des|from)\s+([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)?(?!\d)/gi;
  for (const m of String(description ?? '').matchAll(re)) out.add(`${m[2].padStart(2, '0')}:${m[3] ?? '00'}`);
  return [...out];
}

// The event's start as local HH:MM in its market (Algiers UTC+1, no DST).
export function localTime(iso, market = 'DZ') {
  const d = new Date(Date.parse(iso) + (OFFSET_H[market] ?? 0) * 3600e3);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

// A contradiction: the text states start time(s) and none is the structured start.
// The event is then held for review: we can't know which one is right.
export function startConflict(e, market = 'DZ') {
  const stated = statedStartTimes(e.description);
  if (!stated.length) return null;
  const actual = localTime(e.startTime, market);
  return stated.includes(actual) ? null : { stated, structured: actual };
}

// Everything the page says about where: street, postcode, town, region.
function address(loc) {
  const l = [].concat(loc ?? [])[0]; const a = l && typeof l === 'object' ? l.address : null;
  if (!a) return typeof l === 'string' ? text(l) : null;
  return typeof a === 'string' ? text(a) : [a.streetAddress, a.postalCode, a.addressLocality, a.addressRegion].map(text).filter(Boolean).join(', ') || null;
}

// dayOnly: also keep events that state a date without a time (timeKnown false), for callers
// that can show a date alone. Without it they are dropped, as a "tonight" list needs a time.
export function extractEvents(html, { pageUrl = null, market = 'DZ', now = Date.now(), dayOnly = false } = {}) {
  const midnight = (v) => (dayOnly && /^\d{4}-\d{2}-\d{2}$/.test(text(v) ?? '') ? parseStart(`${text(v)}T00:00`, market) : null);
  const seen = new Set();
  const out = [];
  for (const node of blocks(html).flatMap((b) => flatten(b))) {
    if (!isEvent(node)) continue;
    const title = text(node.name);
    const timed = parseStart(node.startDate, market); const start = timed ?? midnight(node.startDate);
    if (!title || !start) continue;
    const end = node.endDate ? parseStart(node.endDate, market) ?? midnight(node.endDate) : null;
    const startMs = Date.parse(start);
    const endMs = end ? Date.parse(end) : null;
    if (timed ? (endMs != null ? endMs <= now : startMs + 12 * 3600e3 <= now) : (endMs ?? startMs) + 24 * 3600e3 <= now) continue; // a day lasts until it is over
    const url = text(node.url) || pageUrl;
    const key = `${url}|${start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      type: [].concat(node['@type'] ?? [])[0] ?? 'Event',
      startTime: start,
      endTime: end && endMs > startMs ? end : null,
      sourceUrl: url,
      description: text(node.description),
      image: text(node.image),
      status: status(node.eventStatus),
      soldOut: soldOut(node.offers),
      timeKnown: !!timed,
      online: /Online/i.test(String(text(node.eventAttendanceMode) ?? '')) && !/Mixed/i.test(String(text(node.eventAttendanceMode))),
      address: address(node.location),
      locality: locality(node.location),
      venue: venueName(node.location),
      organiser: text(node.organizer), // stated by the page; the caller checks it isn't just the website's own name
      ...price(node.offers),
    });
  }
  return out;
}
