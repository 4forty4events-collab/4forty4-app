// Reading a venue's real opening hours.
//
// `venues.hours` is a jsonb map of day name -> human range, exactly as the source feeds
// give it: { "Monday": "11 AM–12 AM", "Sunday": "Closed" }. It is display text, not a
// schema, so everything here is defensive: anything we cannot parse confidently returns
// null and the UI shows nothing rather than guessing. A wrong "closes in 20 minutes" is
// worse than no answer — it would send someone running to a place that is open till one.
//
// Note the separator: the feeds use an EN DASH (–), not a hyphen. Both are accepted.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "9 AM" · "11:30 PM" · "12 AM" -> minutes since midnight, or null.
function parseClock(raw) {
  const s = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 12 || min > 59) return null;
  if (m[3] === 'AM' && h === 12) h = 0;          // 12 AM = midnight
  if (m[3] === 'PM' && h !== 12) h += 12;        // 12 PM stays noon
  return h * 60 + min;
}

// One day's text -> { open, close, overnight } in minutes, or a sentinel.
export function parseDayRange(text) {
  // "6 a.m." and "6.00 am" are the same hour as "6 AM", written by another hand.
  const s = String(text ?? '').trim().replace(/([ap])\.\s?m\.?/gi, '$1m').replace(/(\d)\.(\d\d)/g, '$1:$2');
  if (!s) return null;
  if (/^closed$/i.test(s)) return { closed: true };
  if (/24\s*hours|24\/7|open 24/i.test(s)) return { allDay: true };

  // A day in two halves: "11 AM–12:30 PM, 3–5:30 PM" (or on two lines). Read whole or not at all.
  const halves = s.split(/\s*[\n,;]\s*/).filter(Boolean);
  if (halves.length > 1) {
    const ranges = halves.map((h) => parseDayRange(h));
    if (ranges.some((r) => !r || r.closed || r.allDay) || ranges.some((r, i) => i && (ranges[i - 1].overnight || r.open < ranges[i - 1].close))) return null;
    return { open: ranges[0].open, close: ranges.at(-1).close, overnight: ranges.at(-1).overnight, ranges };
  }

  const parts = s.split(/[–—-]/).map((x) => x.trim()); // en dash, em dash, hyphen
  if (parts.length !== 2) return null;
  const close = parseClock(parts[1]);
  let open = parseClock(parts[0]);
  // "3–5:30 PM": the first half leaves its AM or PM to the second.
  if (open == null && close != null && /^\d{1,2}(:\d{2})?$/.test(parts[0])) {
    const half = parts[1].toUpperCase().match(/(AM|PM)$/)?.[1];
    const same = parseClock(`${parts[0]} ${half}`);
    open = same != null && same < close ? same : null;
  }
  if (open == null || close == null) return null;

  // "6 PM–12 AM" and "8 PM–2 AM" both run past midnight.
  return { open, close, overnight: close <= open };
}

// Status right now for a venue's hours map.
// Returns null when we cannot tell — no hours, unparseable, or an unknown day.
// { open: boolean, closesInMins: number|null, opensInMins: number|null }
export function hoursStatus(hours, now = new Date()) {
  if (!hours || typeof hours !== 'object') return null;

  const todayName = DAYS[now.getDay()];
  const yesterdayName = DAYS[(now.getDay() + 6) % 7];
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const today = parseDayRange(hours[todayName]);
  if (!today) return null;
  if (today.allDay) return { open: true, closesInMins: null, opensInMins: null };

  // A range that began yesterday and runs past midnight can still be open now.
  const yest = parseDayRange(hours[yesterdayName]);
  if (yest && !yest.closed && !yest.allDay && yest.overnight && nowMins < yest.close) {
    return { open: true, closesInMins: yest.close - nowMins, opensInMins: null };
  }

  if (today.closed) return { open: false, closesInMins: null, opensInMins: null };

  if (today.ranges) {
    for (const r of today.ranges) {
      const end = r.overnight ? r.close + 1440 : r.close;
      if (nowMins < r.open) return { open: false, closesInMins: null, opensInMins: r.open - nowMins };
      if (nowMins < end) return { open: true, closesInMins: end - nowMins, opensInMins: null };
    }
    return { open: false, closesInMins: null, opensInMins: null };
  }

  const closeMins = today.overnight ? today.close + 1440 : today.close;
  if (nowMins >= today.open && nowMins < closeMins) {
    return { open: true, closesInMins: closeMins - nowMins, opensInMins: null };
  }
  if (nowMins < today.open) {
    return { open: false, closesInMins: null, opensInMins: today.open - nowMins };
  }
  return { open: false, closesInMins: null, opensInMins: null };
}

// Today's range as written, for the stop card. Returns the venue's own words.
export function todayHoursText(hours, now = new Date()) {
  if (!hours || typeof hours !== 'object') return null;
  const t = hours[DAYS[now.getDay()]];
  return t ? String(t) : null;
}

// Venue hours are local to the venue's city, so "open now" must use that city's clock,
// not the browser's (someone in Paris planning a night in Algiers).
const MARKET_TZ = { DZ: 'Africa/Algiers', ZW: 'Africa/Harare' };

// A Date whose getDay()/getHours()/getMinutes() read as wall-clock time in the market.
export function marketNow(market, now = new Date()) {
  const tz = MARKET_TZ[market];
  if (!tz) return now;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(now).map((x) => [x.type, x.value]));
    return new Date(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
  } catch {
    return now;
  }
}

// The week as display rows, starting today: [{ day, text, today }]. Only days present.
export function weekRows(hours, now = new Date()) {
  if (!hours || typeof hours !== 'object') return [];
  const rows = [];
  for (let i = 0; i < 7; i += 1) {
    const day = DAYS[(now.getDay() + i) % 7];
    if (hours[day] != null && String(hours[day]).trim()) rows.push({ day, text: String(hours[day]), today: i === 0 });
  }
  return rows;
}
