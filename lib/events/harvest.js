// Scan one organiser's own pages for dated events. No I/O of its own: `getPage(url)` is passed
// in (it returns { html, url } or throws { reason }). Used by the harvest-events function.
import { extractEvents, startConflict, localTime } from './jsonld.js';
import { extractListing, findDates, kindOf, tradeOnly, sameTitle, statusIn, fold } from './listing.js';

const PLACES = ['Djanet', 'Taghit', 'Timimoun', 'Ghardaïa', 'Tamanrasset', 'Assekrem', 'Béni Abbès', 'Béchar', 'Biskra', 'El Oued', 'Oued Souf', 'Bou Saâda', 'Boussaâda', 'Tlemcen', 'Oran', 'Mostaganem', 'Tipaza', 'Cherchell', 'Chréa', 'Tikjda', 'Yakouren', 'Béjaïa', 'Jijel', 'Sétif', 'Djemila', 'Timgad', 'Batna', 'Constantine', 'Annaba', 'El Kala', 'Tizi Ouzou', 'Ténès', 'Zelfana', 'Adrar', 'Laghouat', 'Aïn Témouchent', 'Boumerdès', 'Blida', 'Médéa', 'Guelma', 'Khenchela', 'Tassili', 'Hoggar', 'Alger', 'Algiers'];
const PF = PLACES.map((p) => [new RegExp(`(^|[^a-z])${fold(p)}([^a-z]|$)`), p]);
export const placeIn = (t) => { const s = fold(t); return PF.map(([re, p]) => [re.exec(s)?.index ?? -1, p]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null; };
const cityName = (c) => { const p = placeIn(c); return p === 'Alger' ? 'Algiers' : p; };
const day = (iso) => new Date(Date.parse(iso) + 3600e3).toISOString().slice(0, 10); // Algiers
const strip = (h) => String(h).replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const AGENDA = /agenda|event|evenement|programme|program\b|concert|spectacle|calendar|calendrier|voyages?-organis|nos-voyages|sejours?|circuits?|excursions?|sorties|offres|offers|trips/i;

function agendaLinks(html, base) {
  const out = new Set(); const host = new URL(base).host;
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["']/gi)) { try { const u = new URL(m[1].replace(/&amp;/g, '&'), base); if (u.host === host && AGENDA.test(u.pathname) && u.pathname.split('/').filter(Boolean).length <= 2 && u.href !== base) out.add(u.href); } catch { /* not a link */ } if (out.size >= 3) break; }
  return [...out];
}

// JSON-LD events: dates with midnight in a multi-day event are day-only, not "starts at 00:00".
function structured(html, pageUrl, now) {
  return extractEvents(html, { pageUrl, now }).map((e) => {
    const t = localTime(e.startTime); const startDate = day(e.startTime); const endDate = e.endTime ? day(e.endTime) : null; const night = endDate && Date.parse(e.endTime) - Date.parse(e.startTime) < 36 * 3600e3 && t !== '00:00';
    const clash = startConflict(e);
    return { url: e.sourceUrl, title: e.title, description: e.description, startDate, endDate: night || endDate === startDate ? null : endDate, time: t === '00:00' ? null : t, endTime: night || (endDate === startDate && t !== '00:00') ? localTime(e.endTime) : null, venue: e.venue, price: e.price, currency: e.currency === 'DZD' || e.currency === 'USD' ? e.currency : null, status: e.soldOut ? 'sold_out' : e.status, place: e.locality, evidence: 'structured', notes: clash ? [`time_conflict:${clash.stated.join(',')}/${clash.structured}`] : [] };
  });
}
const seller = (html) => { const m = /"seller"\s*:\s*\{[^}]*"name"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(html); try { return m ? JSON.parse(`"${m[1]}"`) : null; } catch { return null; } };

export async function scanOrganiser(org, { getPage, now = Date.now(), maxPages = 4, maxDetails = 12 }) {
  const seeds = org.scanUrls?.length ? org.scanUrls : org.website ? [org.website] : [];
  if (!seeds.length) return { items: [], pages: 0, failure: 'no_page' };
  const queue = [...seeds]; const seen = new Set(); const found = []; let pages = 0; let failure = null;
  while (queue.length && pages < maxPages) {
    const url = queue.shift(); if (seen.has(url)) continue; seen.add(url);
    let page; try { page = await getPage(url); } catch (e) { failure ??= e.reason ?? 'unreachable'; continue; }
    pages += 1;
    found.push(...structured(page.html, page.url, now));
    for (const x of extractListing(page.html, { pageUrl: page.url, now })) if (!found.some((f) => f.url === x.url && f.startDate === x.startDate)) found.push({ ...x, evidence: 'listing', notes: [] });
    if (!org.scanUrls?.length) for (const l of agendaLinks(page.html, page.url)) if (!seen.has(l)) queue.push(l);
  }
  if (!pages) return { items: [], pages, failure };
  // Look at each item's own page: it has the last word.
  const items = []; let looked = 0;
  for (const f of found) {
    if (f.evidence === 'structured') { items.push(f); continue; }
    if (looked >= maxDetails) { items.push({ ...f, notes: ['not_opened'] }); continue; }
    looked += 1;
    let d; try { d = await getPage(f.url); } catch { items.push({ ...f, notes: ['detail_unreachable'] }); continue; }
    const s = structured(d.html, d.url, now); const same = s.find((x) => x.startDate === f.startDate) ?? (s.length === 1 ? s[0] : null);
    if (same) { items.push({ ...same, url: f.url, price: same.price ?? f.price, currency: same.price != null ? same.currency : f.currency, notes: [...same.notes, ...(same.startDate !== f.startDate ? [`date_conflict:${f.startDate}/${same.startDate}`] : [])] }); continue; }
    const text = strip(d.html); const confirmed = findDates(text).some((x) => x.start === f.startDate);
    const status = f.status !== 'scheduled' ? f.status : statusIn(text.slice(Math.max(0, text.indexOf(f.title)), text.indexOf(f.title) + 600));
    items.push({ ...f, status, host: seller(d.html), evidence: confirmed ? 'page' : 'listing', notes: confirmed ? [] : ['date_only_on_list'] });
  }
  const out = [];
  for (const i of items) {
    const days = i.endDate ? Math.round((Date.parse(i.endDate) - Date.parse(i.startDate)) / 864e5) + 1 : 1;
    if (out.some((o) => o.startDate === i.startDate && (o.url === i.url || sameTitle(o.title, i.title)))) continue;
    const category = kindOf({ title: i.title, snippet: i.snippet ?? '', organiserKind: org.kind === 'listing' && i.host ? 'agency' : org.kind });
    const trip = category === 'tourism'; const dest = placeIn(i.title.replace(/(depuis|départ (?:de|d')|from)\s*\S+/gi, ' '));
    const notes = [...i.notes]; if (tradeOnly(i.title)) notes.push('trade'); if (trip && !dest) notes.push('destination_unclear'); if (!trip && days > 7 && !/festival|salon|exposition|exhibition|ramadan|foire|معرض/.test(fold(i.title))) notes.push('long_run'); if (!i.time && !i.endDate) notes.push('no_time');
    if (/omra|hajj|عمرة/.test(fold(i.title))) continue; // pilgrimages are not outings
    out.push({ source_url: i.url, title: i.title.replace(/^\s*\d{1,2}[/.-]\d{1,2}[/.-]20\d\d[\s,:–-]+(?=\p{L}{3})/u, '').trim(), description: i.description?.slice(0, 1500) ?? null, category, start_date: i.startDate, end_date: i.endDate, start_time: i.time === '00:00' ? null : i.time, end_time: i.endTime ?? null, city: trip ? null : cityName(i.place) ?? (dest === 'Alger' ? 'Algiers' : dest) ?? org.city ?? null, destination: trip ? dest : null, place: trip ? null : i.venue ?? null, price: i.price ?? null, currency: i.price != null ? i.currency : null, host_name: i.host?.trim() || null, event_status: i.status, evidence: i.evidence, notes });
  }
  return { items: out, pages, failure: null };
}

// How a find relates to what we already have. `events` and `items` are same-market rows.
export function verdictFor(x, { events, items }) {
  const mine = events.filter((e) => e.source_url === x.source_url);
  const exact = mine.find((e) => day(e.start_time) === x.start_date);
  if (exact) { const last = exact.end_time ? day(new Date(Date.parse(exact.end_time) - 1).toISOString()) : null; const night = exact.end_time && Date.parse(exact.end_time) - Date.parse(exact.start_time) < 24 * 3600e3;
    const changed = exact.title !== x.title || (x.price != null && Number(exact.price) !== Number(x.price)) || exact.status !== x.event_status || (night || last === x.start_date ? null : last) !== (x.end_date ?? null); return { verdict: changed ? 'updated' : 'duplicate', event_id: exact.id }; }
  if (mine.length === 1 && x.evidence !== 'listing') return { verdict: 'updated', event_id: mine[0].id, note: `moved_from:${day(mine[0].start_time)}` };
  // two agencies can run the same trip on the same day: those are two trips, not a duplicate
  const sameSeller = (o) => x.category !== 'tourism' || (o.price != null && Number(o.price) === Number(x.price)) || (o.host_name ?? o.source_name ?? null) === (x.host_name ?? null);
  const twin = events.find((e) => e.start_time && day(e.start_time) === x.start_date && sameTitle(e.title, x.title) && sameSeller(e));
  if (twin) return { verdict: 'duplicate', event_id: twin.id, note: 'same_as_published' };
  if (items.some((i) => i.source_url !== x.source_url && i.start_date === x.start_date && sameTitle(i.title, x.title) && sameSeller(i))) return { verdict: 'duplicate', event_id: null, note: 'same_as_found' };
  return { verdict: x.notes.some((n) => /conflict/.test(n)) ? 'conflict' : 'new', event_id: null };
}
