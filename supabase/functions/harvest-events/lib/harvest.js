// Scan one organiser's own pages for dated events. No I/O of its own: `getPage(url)` is passed
// in (it returns { html, url } or throws { reason }). Used by the harvest-events function.
import { extractEvents, startConflict, localTime } from './jsonld.js';
import { extractListing, findDates, kindOf, sameTitle, statusIn, fold } from './listing.js';
import { placeIn, hallAndTown, townOf, english, abroadIn } from './places.js';
import { feedsOf, fromTribe, fromIcs } from './feeds.js';
import { audienceOf, confidenceOf } from './quality.js';

export { placeIn };
const day = (iso) => new Date(Date.parse(iso) + 3600e3).toISOString().slice(0, 10); // Algiers
const strip = (h) => String(h).replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
const AGENDA = /agenda|event|evenement|programme|program\b|concert|spectacle|calendar|calendrier|voyages?-organis|nos-voyages|sejours?|circuits?|excursions?|sorties|offres|offers|trips/i;

function agendaLinks(html, base) {
  const out = new Set(); const host = new URL(base).host;
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["']/gi)) { try { const u = new URL(m[1].replace(/&amp;/g, '&'), base); if (u.host === host && AGENDA.test(u.pathname) && !ITEM.test(u.pathname) && u.pathname.split('/').filter(Boolean).length <= 2 && u.href !== base) out.add(u.href); } catch { /* not a link */ } if (out.size >= 3) break; }
  return [...out];
}

// Pages that look like one event or trip each. Some lists print "20 DÉC" with no year, or draw
// their cards by script; the event's own page then has to speak for itself.
const ITEM = /\/(events?|evenements?|spectacles?|programmes?|program|concerts?|trips?|tours?|voyages?|circuits?|sejours?|excursions?|sorties|offers?|offres?)\/(?!page|category|categorie|tag|map|create|search|today)[^/?#]{6,}\/?$/i;
function itemLinks(html, base) {
  const out = new Set(); const host = new URL(base).host;
  for (const m of String(html).matchAll(/<a\b[^>]*?href=["']([^"'#]+)["']/gi)) { try { const u = new URL(m[1].replace(/&amp;/g, '&'), base); if (u.host === host && ITEM.test(u.pathname)) out.add(u.origin + u.pathname); } catch { /* not a link */ } if (out.size >= 60) break; }
  return [...out];
}
// An event page without machine-readable data: its heading, and its date when the page states
// exactly one that is not over. Two different dates on a page are nobody's to choose between.
function fromPage(html, url, now, today) {
  const main = String(html).replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, ' '); const title = strip(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(main)?.[1] ?? '').replace(/&#0?39;|&rsquo;/g, "'").replace(/&amp;/g, '&').trim();
  if (title.length < 4 || title.length > 140 || /404|introuvable|not found/i.test(title)) return null;
  const all = findDates(strip(main), { now }); const ahead = all.filter((d) => (d.end ?? d.start) >= today); const days = new Set(all.map((d) => `${d.start}/${d.end ?? ''}`));
  if (!ahead.length || days.size !== 1) return null; const d = ahead.find((x) => x.time) ?? ahead[0]; const at = venueIn(html);
  return { url, title, startDate: d.start, endDate: d.end, time: d.time, status: statusIn(title), venue: at?.venue ?? null, address: at?.near ?? null, evidence: 'page', notes: d.inferred ? ['year_from_weekday'] : [] };
}

// JSON-LD events: dates with midnight in a multi-day event are day-only, not "starts at 00:00".
function structured(html, pageUrl, now) {
  // A start at this very minute (give or take a time zone) was filled in by the site's software,
  // not by an organiser: real events start on a round one.
  const machine = (v) => { const ms = Date.parse(v); const off = Math.abs(ms - now); return off < 3.1 * 3600e3 && Math.min(off % 3600e3, 3600e3 - (off % 3600e3)) < 4 * 60e3 && new Date(ms).getUTCMinutes() % 5 !== 0; };
  return extractEvents(html, { pageUrl, now, dayOnly: true }).filter((e) => !machine(e.startTime) && now - Date.parse(e.startTime) < 366 * 864e5).map((e) => {
    const t = localTime(e.startTime); const startDate = day(e.startTime); const endDate = e.endTime ? day(e.endTime) : null; const night = endDate && Date.parse(e.endTime) - Date.parse(e.startTime) < 36 * 3600e3 && t !== '00:00';
    const clash = startConflict(e);
    return { url: e.sourceUrl, title: e.title, description: e.description, startDate, endDate: night || endDate === startDate ? null : endDate, // over several days, one opening hour says little and is often the site's default
      stated: t, time: t === '00:00' || (endDate && !night && endDate !== startDate) ? null : t, endTime: night || (endDate === startDate && t !== '00:00') ? localTime(e.endTime) : null, venue: e.venue, price: e.price, currency: e.currency === 'DZD' || e.currency === 'USD' ? e.currency : null, status: e.soldOut ? 'sold_out' : e.status, place: e.locality, address: e.address, online: e.online, evidence: 'structured', notes: clash ? [`time_conflict:${clash.stated.join(',')}/${clash.structured}`] : [] };
  });
}
// The hall a ticket page names under "Lieu", "Espace", "Salle", "Venue".
const LABELLED = /^(details?|billets?|tickets?|dates?|voir|plan|carte|map|itineraire|gratuit|:)$/;
export function venueIn(html) {
  const parts = String(html).replace(/<(script|style|svg|noscript|nav|header|footer)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '|').replace(/&nbsp;/g, ' ').replace(/&#0?39;|&#x27;|&rsquo;|&#8217;/gi, "'").replace(/&amp;/g, '&').split('|').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    const m = /^(espace|lieu|salle|venue|location|المكان|القاعة)\s*(?::\s*(.*))?$/i.exec(parts[i]); if (!m) continue;
    const next = m[2] ? [m[2], parts[i + 1]] : parts.slice(i + 1, i + 5).filter((x) => !LABELLED.test(fold(x)));
    const name = next[0]; if (!name || name.length < 4 || name.length > 90 || !/\p{L}{3}/u.test(name) || findDates(name).length) continue;
    return { venue: name, near: [name, ...(m[2] ? [] : next.slice(1, 3))].join(', ') };
  }
  for (const p of parts) { const h = p.length < 90 && !findDates(p).length && hallAndTown(p); if (h) return h; }
  return null;
}
const seller = (html) => { const m = /"seller"\s*:\s*\{[^}]*"name"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(html); try { return m ? JSON.parse(`"${m[1]}"`) : null; } catch { return null; } };

export async function scanOrganiser(org, { getPage, now = Date.now(), maxPages = 4, maxDetails = 12, fresh = () => false }) {
  const seeds = org.scanUrls?.length ? org.scanUrls : org.website ? [org.website] : [];
  if (!seeds.length) return { items: [], pages: 0, failure: 'no_page' };
  const queue = [...seeds]; const seen = new Set(); const found = []; let pages = 0; let failure = null; const today = day(new Date(now).toISOString()); const feeds = new Set(); const links = new Set();
  const add = (x) => { if (!found.some((f) => f.url === x.url && f.startDate === x.startDate)) found.push(x); };
  while (queue.length && pages < maxPages) {
    const url = queue.shift(); if (seen.has(url)) continue; seen.add(url);
    let page; try { page = await getPage(url); } catch (e) { failure ??= e.reason ?? 'unreachable'; continue; }
    pages += 1;
    structured(page.html, page.url, now).forEach(add);
    for (const f of feedsOf(page.html, page.url)) { // a calendar made for machines beats reading the page
      if (feeds.has(f.url) || feeds.size >= 2) continue; feeds.add(f.url);
      try { const d = await getPage(f.url); (f.kind === 'tribe' ? fromTribe(d.html, { today }) : fromIcs(d.html, { today, pageUrl: page.url })).forEach(add); } catch { /* the page itself still counts */ }
    }
    for (const x of extractListing(page.html, { pageUrl: page.url, now })) add({ ...x, evidence: 'listing', notes: x.inferred ? ['year_from_weekday'] : [] });
    for (const l of itemLinks(page.html, page.url)) links.add(l);
    if (!org.scanUrls?.length) for (const l of agendaLinks(page.html, page.url)) if (!seen.has(l)) queue.push(l);
  }
  if (!pages) return { items: [], unchanged: [], pages, failure };
  // Look at each item's own page: it has the last word.
  const items = []; const unchanged = []; let looked = 0; const bare = (u) => u.replace(/[?#].*$/, '').replace(/\/$/, ''); const listed = new Set(found.map((f) => bare(f.url)));
  for (const f of found) {
    if (f.evidence === 'structured') { items.push(f); continue; }
    if (fresh(f)) { unchanged.push({ source_url: f.url, start_date: f.startDate }); continue; } // opened lately: the turn goes to one we haven't seen
    if (looked >= maxDetails) { items.push({ ...f, notes: [...f.notes, 'not_opened'] }); continue; }
    looked += 1;
    let d; try { d = await getPage(f.url); } catch { items.push({ ...f, notes: [...f.notes, 'detail_unreachable'] }); continue; }
    const s = structured(d.html, d.url, now); const same = s.find((x) => x.startDate === f.startDate) ?? (s.length === 1 ? s[0] : null);
    if (same) { items.push({ ...same, url: f.url, price: same.price ?? f.price, currency: same.price != null ? same.currency : f.currency, notes: [...same.notes, ...(same.startDate !== f.startDate ? [`date_conflict:${f.startDate}/${same.startDate}`] : [])] }); continue; }
    const text = strip(d.html); const stated = findDates(text); const confirmed = stated.some((x) => x.start === f.startDate); const at = venueIn(d.html);
    const status = f.status !== 'scheduled' ? f.status : statusIn(text.slice(Math.max(0, text.indexOf(f.title)), text.indexOf(f.title) + 600));
    items.push({ ...f, status, host: seller(d.html), venue: at?.venue ?? null, address: at?.near ?? null, film: /cat[ée]gorie\s*:?\s*cin[ée]ma/i.test(text), evidence: confirmed ? 'page' : 'listing', notes: confirmed ? [] : [...f.notes, 'date_only_on_list'] }); // a year written on its own page settles an inferred one
  }
  for (const url of links) {
    if (looked >= maxDetails) break; if (listed.has(bare(url)) || seen.has(url) || fresh({ url })) continue;
    looked += 1; let d; try { d = await getPage(url); } catch { continue; }
    const s = structured(d.html, d.url, now).filter((x) => bare(x.url ?? url) === bare(url) || bare(x.url) === bare(d.url)); const x = s.length ? s : [fromPage(d.html, url, now, today)].filter(Boolean);
    for (const e of x.slice(0, 5)) items.push({ ...e, url, alone: !s.length });
  }
  // One date on page after page of different trips is the site's banner ("eclipse, 2 August"), not theirs.
  const span = (i) => `${i.startDate}/${i.endDate ?? ''}`; const banner = {}; for (const i of items) if (i.alone) (banner[span(i)] ??= new Set()).add(fold(i.title));
  for (let n = items.length - 1; n >= 0; n -= 1) if (items[n].alone && banner[span(items[n])].size >= 4) items.splice(n, 1);
  // One hour on nearly everything is the site's default, not when things start.
  const hours = {}; for (const i of items) if (i.stated && i.stated !== '00:00') hours[i.stated] = (hours[i.stated] ?? 0) + 1;
  const total = Object.values(hours).reduce((a, b) => a + b, 0); const usual = total >= 8 ? Object.keys(hours).find((h) => hours[h] / total >= 0.35) : null;
  for (const i of items) if (usual && i.stated === usual && i.time === usual) { i.time = null; i.endTime = null; }
  // The list and the page of one event under two addresses: keep the better one, with what the other knew.
  const strength = { structured: 3, page: 2, listing: 1 }; items.sort((a, b) => strength[b.evidence] - strength[a.evidence]);
  for (let n = items.length - 1; n > 0; n -= 1) {
    const b = items[n]; const a = items.slice(0, n).find((x) => x.startDate === b.startDate && fold(x.title) === fold(b.title) && !(x.venue && b.venue && x.venue !== b.venue) && (b.evidence === 'listing' || x.url === b.url)); if (!a) continue;
    if (a.price == null && b.price != null) { a.price = b.price; a.currency = b.currency; } items.splice(n, 1);
  }
  const out = [];
  for (const i of items) {
    const days = i.endDate ? Math.round((Date.parse(i.endDate) - Date.parse(i.startDate)) / 864e5) + 1 : 1;
    if (out.some((o) => o.startDate === i.startDate && (o.url === i.url || sameTitle(o.title, i.title)))) continue;
    const guess = kindOf({ title: i.title, snippet: i.snippet ?? '', organiserKind: org.kind === 'listing' && i.host ? 'agency' : org.kind });
    // a site that only lists trips lists trips, however the title is worded
    const category = guess === 'culture' && org.types?.length === 1 && org.types[0] === 'tourism' ? 'tourism' : guess;
    const trip = category === 'tourism'; const dest = placeIn(i.title.replace(/(depuis|départ (?:de|d')|from)\s*\S+/gi, ' '));
    if (/omra|hajj|عمرة|عمره|الحرم|location (de |d')?(voiture|vehicule|appartement)|car rental|كراء السيارات|^billets? |^(vol|flight)s? /.test(fold(i.title))) continue; // pilgrimages, car hire and plane tickets are not outings
    const notes = [...i.notes]; const add = (n) => { if (!notes.includes(n)) notes.push(n); };
    // The town: what the address says, then the venue's name, then the title. The organiser's own
    // town only when it is a building where its events happen; a promoter's office proves nothing.
    const abroad = abroadIn([i.title, i.address, i.place, i.venue].filter(Boolean).join(' ')); const audience = audienceOf({ title: i.title, online: i.online, abroad, film: i.film, days });
    const city = trip ? null : abroad ? null : english(townOf(i.address) ?? placeIn(i.venue) ?? placeIn(i.place) ?? dest ?? (['venue', 'fair'].includes(org.kind) ? placeIn(org.city) : null));
    if (trip && !dest && !abroad) add('destination_unclear'); if (!trip && !city && !i.online && !abroad) add('town_unclear');
    if (!trip && !i.film && days > 7 && !/festival|salon|exposition|exhibition|ramadan|foire|معرض/.test(fold(i.title))) add('long_run'); if (!i.time && !i.endDate) add('no_time');
    const item = { source_url: i.url, title: i.title.replace(/^\s*\d{1,2}[/.-]\d{1,2}[/.-]20\d\d[\s,:–-]+(?=\p{L}{3})/u, '').trim(), description: ['listing', 'ticketing'].includes(org.kind) ? null : i.description?.slice(0, 1500) ?? null, category, start_date: i.startDate, end_date: i.endDate, start_time: i.time === '00:00' ? null : i.time ?? null, end_time: i.endTime ?? null, city, destination: trip ? dest : null, place: trip ? null : i.venue ?? null, address: trip ? null : i.address ?? null, price: i.price ?? null, currency: i.price != null ? i.currency : null, host_name: i.host?.trim() || null, event_status: i.status, evidence: i.evidence, audience, notes };
    out.push({ ...item, ...confidenceOf(item) });
  }
  return { items: out.sort((a, b) => a.start_date.localeCompare(b.start_date)), unchanged, pages, failure: null };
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
  const other = items.find((i) => i.source_url !== x.source_url && i.start_date === x.start_date && sameTitle(i.title, x.title) && sameSeller(i));
  if (other) return { verdict: 'duplicate', event_id: null, note: 'same_as_found', of: other.source_url };
  // Another site lists the same thing on days inside this one's run ("26-27 Dec" and "27 Dec").
  const host = (u) => { try { return new URL(u).host; } catch { return u; } }; const last = (i) => i.end_date ?? i.start_date;
  const run = x.category !== 'tourism' && x.city && items.find((i) => i.city === x.city && host(i.source_url) !== host(x.source_url) && i.start_date <= last(x) && last(i) >= x.start_date && sameTitle(i.title, x.title));
  if (run) return { verdict: 'duplicate', event_id: null, note: 'same_as_found', of: run.source_url };
  // Same hall, same day, same hour under another name (often another language): a person decides.
  const hall = (p) => fold(p).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (x.place && x.start_time && items.some((i) => i.source_url !== x.source_url && i.start_date === x.start_date && i.start_time === x.start_time && i.place && hall(i.place) === hall(x.place))) return { verdict: 'conflict', event_id: null, note: 'possible_duplicate' };
  return { verdict: x.notes.some((n) => /conflict/.test(n)) ? 'conflict' : 'new', event_id: null };
}
