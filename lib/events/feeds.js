// Calendars a site publishes for machines: The Events Calendar's REST feed (WordPress) and
// iCalendar files. Pure parsing; the caller fetches. Same item shape as the page readers.
const clean = (v) => String(v ?? '').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() || null;
const DATE = /^(20\d\d-\d\d-\d\d)(?:[ T](\d\d:\d\d))?/;

// Where the feeds of a page are, if it has any: [{ kind, url }]
export function feedsOf(html, pageUrl) {
  const s = String(html ?? ''); const out = []; const add = (kind, href) => { try { const u = new URL(href.replace(/&amp;/g, '&').replace(/^webcals?:/i, 'https:'), pageUrl); if (u.host === new URL(pageUrl).host && !out.some((o) => o.url === u.href)) out.push({ kind, url: u.href }); } catch { /* not an address */ } };
  if (/tribe[-_]events|\/wp-json\/tribe\/events/.test(s)) add('tribe', '/wp-json/tribe/events/v1/events?per_page=50');
  for (const m of s.matchAll(/<(?:a|link)\b[^>]*>/gi)) { const h = /href=["']([^"']+)["']/i.exec(m[0])?.[1]; if (h && (/type=["']text\/calendar["']/i.test(m[0]) || /\.ics(\?|$)|[?&]ical=1/i.test(h))) add('ics', h); }
  return out.slice(0, 2);
}

export function fromTribe(text, { today }) {
  let d; try { d = JSON.parse(text); } catch { return []; }
  return (Array.isArray(d?.events) ? d.events : []).flatMap((e) => {
    const a = DATE.exec(e.start_date ?? ''); const b = DATE.exec(e.end_date ?? ''); const title = clean(e.title); if (!a || !title || !/^https?:/.test(e.url ?? '') || (b?.[1] ?? a[1]) < today) return [];
    const v = e.venue && !Array.isArray(e.venue) ? e.venue : {}; const n = e.cost_details?.values?.length === 1 ? Number(e.cost_details.values[0]) : null; const cur = /DZD|DA|دج/.test(`${e.cost_details?.currency_code ?? ''}${e.cost_details?.currency_symbol ?? ''}`) ? 'DZD' : null;
    const long = b && b[1] > a[1];
    return [{ url: e.url, title, startDate: a[1], endDate: long ? b[1] : null, time: e.all_day || long ? null : a[2] ?? null, endTime: e.all_day || long ? null : b?.[2] && b[2] !== a[2] ? b[2] : null, venue: clean(v.venue), address: clean([v.address, v.city].filter(Boolean).join(', ')), price: Number.isFinite(n) && (cur || n === 0) ? n : null, currency: cur, status: /cancel/i.test(e.status ?? '') ? 'cancelled' : 'scheduled', evidence: 'structured', notes: [] }];
  });
}

export function fromIcs(text, { today, pageUrl }) {
  const lines = String(text ?? '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/); const out = []; let e = null;
  const val = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  // A time in UTC ("Z") is moved to Algiers; one without is already local.
  const when = (v) => { const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?$/.exec(v ?? ''); if (!m) return null; const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0) + (m[6] ? 1 : 0), +(m[5] ?? 0))).toISOString(); return { day: t.slice(0, 10), time: m[4] ? t.slice(11, 16) : null }; };
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') { e = {}; continue; }
    if (l === 'END:VEVENT' && e) {
      const a = when(e.DTSTART); const b = when(e.DTEND); const title = clean(val(e.SUMMARY ?? ''));
      // an all-day end is the day after the last one
      const last = b ? (b.time ? b.day : new Date(Date.parse(b.day) - 864e5).toISOString().slice(0, 10)) : null;
      if (a && title && (last ?? a.day) >= today && !e.RRULE) { const long = last && last > a.day && !(b.time && Date.parse(last) - Date.parse(a.day) <= 864e5 && b.time < '12:00'); out.push({ url: /^https?:/.test(e.URL ?? '') ? e.URL : pageUrl, title, startDate: a.day, endDate: long ? last : null, time: long ? null : a.time, endTime: long ? null : b?.time ?? null, venue: null, address: clean(val(e.LOCATION ?? '')), price: null, currency: null, status: /CANCELLED/.test(e.STATUS ?? '') ? 'cancelled' : 'scheduled', evidence: 'structured', notes: [] }); }
      e = null; continue;
    }
    const m = e && /^([A-Z-]+)(?:;[^:]*)?:(.*)$/.exec(l); if (m) e[m[1]] ??= m[2];
  }
  return out;
}
