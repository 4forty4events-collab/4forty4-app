import fs from 'node:fs';
// Secondary enrichment from businesses' own public websites. Reads at most a few pages per
// site, honours robots.txt, records the page each fact came from. Facebook / Instagram pages
// are recorded as links; their content sits behind a login and is not scraped.
import { RIGHTS } from './db.mjs';
import { classifyUrl, phoneKey } from './normalize.mjs';
import { groupOf } from './categories.mjs';
import { render, looksEmpty } from './render.mjs';
import { memoryGate, freeMb, stats as memStats } from './resources.mjs';

const UA = 'PurdayDiscovery/0.1 (+https://purday.app)';
const MAX_BYTES = 2_000_000;
const robotsCache = new Map();

export async function get(url, { timeoutMs = 15000 } = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/pdf;q=0.8,*/*;q=0.5', 'accept-language': 'fr,ar;q=0.8,en;q=0.6' }, redirect: 'follow', signal: ctrl.signal });
    const type = r.headers.get('content-type') ?? '';
    const reader = r.body?.getReader(); let size = 0; const chunks = [];
    if (reader) for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) { ctrl.abort(); break; } chunks.push(value); }
    const buf = Buffer.concat(chunks);
    return { status: r.status, url: r.url, type, text: /html|xml|text/.test(type) ? buf.toString('utf8') : '', bytes: size };
  } finally { clearTimeout(t); }
}

export async function allowed(url) {
  const u = new URL(url); const key = u.origin;
  if (!robotsCache.has(key)) {
    let rules = [];
    try {
      const r = await get(`${key}/robots.txt`, { timeoutMs: 8000 });
      if (r.status === 200) {
        let applies = false;
        for (const raw of r.text.split(/\r?\n/)) {
          const line = raw.replace(/#.*/, '').trim(); const [k, ...rest] = line.split(':'); const v = rest.join(':').trim();
          if (/^user-agent$/i.test(k)) applies = v === '*' || /purday/i.test(v);
          else if (applies && /^disallow$/i.test(k) && v) rules.push(v);
        }
      }
    } catch { /* no robots.txt reachable: treat as allowed */ }
    robotsCache.set(key, rules);
  }
  return !robotsCache.get(key).some((p) => u.pathname.startsWith(p));
}

export const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
export const textOf = (html) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|td|section|article)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t ]+/g, ' ').replace(/\n\s*/g, '\n');

export const PRICE = /(\d{1,3}(?:[ .  ]\d{3})+|\d{4,7})(?:[.,]\d{1,2})?\s*(DA|DZD|dinars?|د\.?ج|دج|دينار|€|EUR|euros?)(?![A-Za-z\u0600-\u06FF])/gi;
export const PRICE_BEFORE = /(DA|DZD|€)\s*(\d{1,3}(?:[ . ]\d{3})+|\d{4,7})/gi;
export const DESTINATIONS = ['Omra', 'Umrah', 'Hajj', 'Istanbul', 'Turquie', 'Antalya', 'Bodrum', 'Cappadoce', 'Tunisie', 'Hammamet', 'Sousse', 'Djerba', 'Tabarka', 'Monastir', 'Mahdia', 'Nabeul',
  'Dubaï', 'Dubai', 'Abu Dhabi', 'Émirats', 'Qatar', 'Doha', 'Malaisie', 'Kuala Lumpur', 'Langkawi', 'Thaïlande', 'Phuket', 'Bangkok', 'Bali', 'Indonésie', 'Maldives', 'Zanzibar',
  'Égypte', 'Egypte', 'Caire', 'Charm el-Cheikh', 'Sharm', 'Hurghada', 'Louxor', 'Maroc', 'Marrakech', 'Agadir', 'Espagne', 'Barcelone', 'Madrid', 'France', 'Paris', 'Italie', 'Rome',
  'Azerbaïdjan', 'Bakou', 'Baku', 'Géorgie', 'Tbilissi', 'Ouzbékistan', 'Russie', 'Moscou', 'Arabie saoudite', 'La Mecque', 'Médine', 'Jordanie', 'Liban', 'Chine', 'Japon', 'Kenya',
  'Djanet', 'Tamanrasset', 'Taghit', 'Timimoun', 'Ghardaïa', 'Ghardaia', 'Béni Abbès', 'Sahara', 'Hoggar', 'Tassili', 'Béjaïa', 'Bejaia', 'Jijel', 'Oran', 'Annaba', 'Constantine',
  'Tlemcen', 'Tikjda', 'Tipaza', 'Cherchell', 'Biskra', 'El Kala', 'Skikda', 'Tizi Ouzou', 'Boumerdès'];
export const DEST_RE = new RegExp(`\\b(${DESTINATIONS.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
export const DATES = /\b(du\s+\d{1,2}(?:\s+\w+)?\s+au\s+\d{1,2}\s+\w+(?:\s+\d{4})?|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{1,2}\s+(?:janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)(?:\s+\d{4})?|\d+\s*(?:jours|nuits|days|nights|ليال|أيام))\b/i;

export function parsePage(html, baseUrl) {
  const out = { title: null, description: null, ogImage: null, emails: new Set(), phones: new Set(), socials: new Set(), whatsapp: new Set(), menu: new Set(), pdf: new Set(), internal: [], prices: [], jsonld: [] };
  out.title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim()).slice(0, 200) || null;
  const meta = (n) => html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*content=["']([^"']*)`, 'i'))?.[1] ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${n}["']`, 'i'))?.[1];
  out.description = decode(meta('description') ?? meta('og:description') ?? '').slice(0, 500) || null;
  const og = meta('og:image'); if (og) try { out.ogImage = new URL(og, baseUrl).href; } catch { /* bad url */ }
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1].trim()); for (const x of [].concat(j['@graph'] ?? j)) if (x && typeof x === 'object') out.jsonld.push(x); } catch { /* invalid json-ld */ }
  }
  const base = new URL(baseUrl);
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decode(m[1].trim()); const label = textOf(m[2]).trim().slice(0, 80);
    if (/^mailto:/i.test(href)) { out.emails.add(href.slice(7).split('?')[0].toLowerCase()); continue; }
    if (/^tel:/i.test(href)) { const k = phoneKey(href.slice(4)); if (k) out.phones.add(k); continue; }
    let u; try { u = new URL(href, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const c = classifyUrl(u.href);
    if (c.kind === 'whatsapp') { out.whatsapp.add(u.href); continue; }
    if (['facebook', 'instagram', 'tiktok', 'youtube', 'x', 'linkedin', 'linkhub'].includes(c.kind)) { if (!/sharer|share\?|intent\/tweet|plugins/.test(u.href)) out.socials.add(u.href.split('?')[0]); continue; }
    if (/\.pdf($|\?)/i.test(u.pathname)) out.pdf.add(u.href);
    if (/menu|carte|men[uú]|قائمة|tarif|prix|price/i.test(href + ' ' + label)) out.menu.add(u.href);
    if (u.hostname === base.hostname) out.internal.push({ url: u.href.split('#')[0], label });
  }
  const text = textOf(html); out.text = text.slice(0, 30000);
  for (const e of text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? []) if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(e) && !/example\.|sentry|wixpress|domain\./i.test(e)) out.emails.add(e.toLowerCase());
  for (const p of text.match(/(?:\+213|00213|\b0)[\s.-]?[2-7](?:[\s.-]?\d){7,8}\b/g) ?? []) { const k = phoneKey(p); if (k) out.phones.add(k); }
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  lines.forEach((l, i) => {
    for (const m of [...l.matchAll(PRICE), ...l.matchAll(PRICE_BEFORE)]) {
      const num = (m[1].match(/\d/) ? m[1] : m[2]).replace(/[ .  ]/g, '');
      const cur = (/€|eur/i.test(m[0]) ? 'EUR' : 'DZD');
      const value = Number(num); if (!value || value < 100 || value > 50_000_000) continue;
      // "Hurghada 2026" then "DA 2026": a year next to a currency word, not a price.
      if (value >= 1990 && value <= 2035 && new RegExp(`\\b${value}\\b`).test(l.replace(m[0], ''))) continue;
      if (value >= 2020 && value <= 2035 && /^\D*\d{4}\D*$/.test(m[0])) continue;
      const ctx = lines.slice(Math.max(0, i - 3), i + 2).join(' · ').slice(0, 400);
      out.prices.push({ text: m[0].trim(), value, currency: cur, line: l.slice(0, 200), context: ctx, above: lines.slice(Math.max(0, i - 3), i + 1).map((x) => x.slice(0, 200)), after: lines.slice(i + 1, i + 3).map((x) => x.slice(0, 120)) });
    }
  });
  return out;
}

// Offer candidates on an agency page: each price with the nearest line above that names a
// destination or reads like a title. Only text that is on the page; nothing inferred.
export const OLD_YEAR = /\b(?:19\d\d|20[01]\d|202[0-4])\b/;
export function offersFrom(page, url) {
  const seen = new Set(); const out = [];
  const TRIP = /voyage|s[ée]jour|circuit|omra|umrah|hajj|excursion|croisi[èe]re|package|forfait|رحلة|عمرة/i;
  // A booking-engine search page (dates in the address) shows live prices, not published packages.
  const dynamic = /[?&](du|au|checkin|checkout|check_in|date|from|to)=/i.test(url);
  for (const p of page.prices) {
    // Title: the nearest line at or above the price (same block) naming a destination or a trip.
    let title = null, dest = null;
    for (let k = p.above.length - 1; k >= 0; k--) {
      const line = p.above[k];
      const d = (line.match(DEST_RE) ?? [])[1];
      if (d || TRIP.test(line)) { title = line; dest = d ?? null; break; }
    }
    if (!title) continue;
    const key = `${title}|${p.text}`; if (seen.has(key)) continue; seen.add(key);
    const window = p.above.concat(p.after).join(' · ');
    out.push({ url, title: title.slice(0, 160), destination: dest, price_text: p.text, price_value: p.value, currency: p.currency,
      // A year of 2024 or earlier in the title or beside the price: probably an old page left online.
      dates_text: (window.match(DATES) ?? [])[0] ?? null, snippet: window.slice(0, 400),
      kind: dynamic ? 'dynamic_price' : OLD_YEAR.test(`${title} ${p.above.slice(-2).join(' ')} ${p.after.slice(0, 2).join(' ')}`) ? 'possibly_stale' : 'published' });
  }
  return out;
}

const pick = (arr, n) => [...arr].slice(0, n);
const OFFER_LINK = /voyage|offre|promo|circuit|s[ée]jour|omra|hajj|umrah|destination|excursion|package|forfait|tour|national|international|h[ôo]tel|nos-|catalogue|رحلات|عروض|عمرة/i;

export async function enrich(db, { limit = 200, agencies = false, overture = false, parallel = 1, stopFile = null, rows: given = null, timeoutMs = 15000, log = console.log } = {}) {
  // --overture: travel businesses known only to Overture (not linked to a Google discovery),
  // enriched from their own website. Keyed 'ovt:<overture id>' so they never mix with places.
  const rows = given ?? (overture ? db.prepare(`select 'ovt:' || o.id place_id, o.name, 'Agence de voyages' category, json_extract(o.websites, '$[0]') website, null website_kind
      from overture_places o where o.category in ('travel_agency','tour_operator','travel_service') and o.websites != '[]'
        and not exists (select 1 from links l where l.source = 'overture' and l.ref = o.id)
        and not exists (select 1 from enrichment e where e.place_id = 'ovt:' || o.id)
      order by o.confidence desc limit ?`).all(limit) : db.prepare(`select p.place_id, p.name, p.category, p.website, p.website_kind from places p
    where p.website is not null and p.website != '' and p.coord_flag != 'outside_region' and not exists (select 1 from enrichment e where e.place_id = p.place_id and e.url = p.website)
    order by case when p.category like '%voyage%' or p.category like '%touris%' then 0 else 1 end, p.review_count desc nulls last limit ?`).all(agencies ? limit * 3 : limit)
    .filter((r) => !agencies || groupOf(r.category) === 'agency').slice(0, limit));
  const insE = db.prepare(`insert into enrichment(place_id, url, kind, status, http_status, fetched_at, title, description, emails, phones, socials, menu_links, pdf_links, price_mentions, og_image, jsonld, pages, error)
    values (?,?,?,?,?,datetime('now'),?,?,?,?,?,?,?,?,?,?,?,?) on conflict(place_id, url) do update set status = excluded.status, http_status = excluded.http_status, fetched_at = excluded.fetched_at,
    title = excluded.title, description = excluded.description, emails = excluded.emails, phones = excluded.phones, socials = excluded.socials, menu_links = excluded.menu_links,
    pdf_links = excluded.pdf_links, price_mentions = excluded.price_mentions, og_image = excluded.og_image, jsonld = excluded.jsonld, pages = excluded.pages, error = excluded.error,
    attempts = case when enrichment.status != 'ok' then coalesce(enrichment.attempts, 1) + 1 else enrichment.attempts end`); // counted when actually fetched again
  const insO = db.prepare('insert or ignore into agency_offers(place_id, url, title, destination, price_text, price_value, currency, dates_text, snippet, kind, retrieved_at) values (?,?,?,?,?,?,?,?,?,?,datetime(\'now\'))');
  const insS = db.prepare(`insert into sources(place_id, source, source_ref, retrieved_at, rights, confidence, fields) values (?,?,?,datetime('now'),?,?,?)
    on conflict(place_id, source, source_ref) do update set retrieved_at = excluded.retrieved_at, fields = excluded.fields`);
  const stats = { sites: 0, ok: 0, blocked: 0, failed: 0, social: 0, emails: 0, offers: 0 };
  const stopped = () => !!stopFile && fs.existsSync(stopFile);
  let cursor = 0;
  const one = async (r) => {
    const c = classifyUrl(r.website);
    if (c.kind !== 'website') {
      // Social profiles: keep the link as a channel; their pages need a login, so no scraping.
      insE.run(r.place_id, r.website, c.kind, 'link_only', null, null, null, '[]', '[]', JSON.stringify([c.url]), '[]', '[]', '[]', null, '[]', 0, null);
      insS.run(r.place_id, 'social', c.url, RIGHTS.social, 0.7, JSON.stringify([c.kind]));
      stats.social++; return;
    }
    stats.sites++;
    try {
      if (!(await allowed(c.url))) { insE.run(r.place_id, r.website, 'website', 'robots_disallow', null, null, null, '[]', '[]', '[]', '[]', '[]', '[]', null, '[]', 0, null); stats.blocked++; return; }
      const home = await get(c.url, { timeoutMs });
      if (home.status >= 400 || !home.text) { insE.run(r.place_id, r.website, 'website', 'http_error', home.status, null, null, '[]', '[]', '[]', '[]', '[]', '[]', null, '[]', 1, home.type); stats.failed++; return; }
      let homeHtml = home.text; let rendered = false;
      if (looksEmpty(homeHtml) && freeMb() > 1500) { const h = await render(home.url); if (h && !looksEmpty(h)) { homeHtml = h; rendered = true; } }
      const pages = [parsePage(homeHtml, home.url)];
      const isAgency = groupOf(r.category) === 'agency' || /voyage|tour|travel/i.test(r.name);
      if (isAgency) {
        const next = [...new Map(pages[0].internal.filter((l) => OFFER_LINK.test(l.url + ' ' + l.label)).map((l) => [l.url, l])).values()].slice(0, 6);
        for (const l of next) {
          if (!(await allowed(l.url))) continue;
          try {
            const pg = await get(l.url);
            let html = pg.status < 400 ? pg.text : '';
            if (rendered || (html && looksEmpty(html))) html = (await render(l.url)) ?? html;
            if (html) pages.push({ ...parsePage(html, pg.url), url: pg.url });
          } catch { /* skip page */ }
          await new Promise((s) => setTimeout(s, 800));
        }
      }
      const merge = (k) => [...new Set(pages.flatMap((p) => [...p[k]]))];
      const ld = pages.flatMap((p) => p.jsonld).filter((x) => /Business|Restaurant|Hotel|Organization|Place|TravelAgency|Store|LocalBusiness/i.test(String(x['@type'])));
      const ldFacts = ld.map((x) => ({ type: x['@type'], telephone: x.telephone, email: x.email, openingHours: x.openingHours ?? x.openingHoursSpecification, priceRange: x.priceRange, address: x.address, menu: x.hasMenu ?? x.menu, sameAs: x.sameAs })).slice(0, 3);
      const emails = merge('emails'); const phones = merge('phones'); const socials = merge('socials').concat(merge('whatsapp'));
      const prices = pages.flatMap((p) => p.prices).slice(0, 40);
      insE.run(r.place_id, r.website, rendered ? 'website_rendered' : 'website', 'ok', home.status, pages[0].title, pages[0].description, JSON.stringify(emails), JSON.stringify(phones), JSON.stringify(socials),
        JSON.stringify(merge('menu').slice(0, 20)), JSON.stringify(merge('pdf').slice(0, 20)), JSON.stringify(prices), pages[0].ogImage, JSON.stringify(ldFacts), pages.length, null);
      const fields = Object.entries({ emails: emails.length, phones: phones.length, socials: socials.length, menu: merge('menu').length, pdf: merge('pdf').length, prices: prices.length, hours: ldFacts.some((x) => x.openingHours) }).filter(([, v]) => v).map(([k]) => k);
      insS.run(r.place_id, 'website', home.url, RIGHTS.website, 0.9, JSON.stringify(fields));
      if (isAgency) for (const p of pages) for (const o of offersFrom(p, p.url ?? home.url)) { insO.run(r.place_id, o.url, o.title, o.destination, o.price_text, o.price_value, o.currency, o.dates_text, o.snippet, o.kind); stats.offers++; }
      stats.ok++; stats.emails += emails.length;
      log(`enrich ${r.name}: ${pages.length} page(s), ${emails.length} email, ${phones.length} phone, ${socials.length} social, ${prices.length} price mention(s)`);
    } catch (e) {
      // ENOTFOUND: the listed domain no longer resolves; a fact about the listing, not a crawl error.
      const code = e.cause?.code ?? null; const dead = code === 'ENOTFOUND';
      insE.run(r.place_id, r.website, 'website', dead ? 'dead_domain' : 'error', null, null, null, '[]', '[]', '[]', '[]', '[]', '[]', null, '[]', 0, `${e.message}${code ? ` (${code})` : ''}`.slice(0, 200));
      dead ? (stats.dead = (stats.dead ?? 0) + 1) : stats.failed++;
    }
  };
  // Each worker takes the next site; different sites, so politeness per host is unchanged.
  const worker = async () => {
    while (cursor < rows.length) {
      if (stopped()) { log('enrich: STOP file found, stopping'); return; }
      await memoryGate(log, 'enrichment ', stopped);
      if (stopped()) return;
      const r = rows[cursor++];
      await one(r);
      stats.done = (stats.done ?? 0) + 1;
      if (stats.done % 100 === 0) log(`enrich: ${stats.done}/${rows.length} done, ${freeMb()} MB free`);
      await new Promise((s) => setTimeout(s, 1000));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  stats.min_free_mb = memStats.minFreeMb; stats.memory_pauses = memStats.pauses;
  log(`enrich: ${JSON.stringify(stats)}`);
  return stats;
}

// Retry failures that can be temporary (timeouts, resets, DNS hiccups, 429/5xx), at most 3 attempts
// in all, with a longer timeout. Dead domains and robots refusals are final and never retried.
export async function retryFailures(db, { parallel = 2, stopFile = null, log = console.log } = {}) {
  const rows = db.prepare(`select p.place_id, p.name, p.category, e.url website, p.website_kind from enrichment e join places p on p.place_id = e.place_id
    where coalesce(e.attempts, 1) < 3 and (e.status = 'error' and (e.error like '%TIMEOUT%' or e.error like '%ECONNRESET%' or e.error like '%EAI_AGAIN%' or e.error like '%aborted%' or e.error like '%SOCKET%' or e.error = 'fetch failed')
      or e.status = 'http_error' and (e.http_status is null or e.http_status in (408, 425, 429) or e.http_status >= 500))`).all();
  log(`retry: ${rows.length} recoverable failures`);
  // One site per host first: a host that is down is contacted once, not once per listing on it.
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const byHost = new Map(); for (const r of rows) { const h = host(r.website); if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(r); }
  const probes = [...byHost.values()].map((g) => g[0]);
  const st1 = await enrich(db, { rows: probes, limit: probes.length, parallel, stopFile, timeoutMs: 30000, log });
  const okStatus = db.prepare('select status from enrichment where place_id = ? and url = ?');
  const rest = []; let downHosts = 0;
  for (const [, g] of byHost) { const s = okStatus.get(g[0].place_id, g[0].website)?.status; if (s === 'ok' || s === 'link_only') rest.push(...g.slice(1)); else if (g.length > 1) downHosts++; }
  log(`retry: ${probes.length} hosts probed; ${rest.length} more listings on hosts that answered; ${downHosts} multi-listing hosts still down (not contacted again)`);
  const st2 = rest.length ? await enrich(db, { rows: rest, limit: rest.length, parallel, stopFile, timeoutMs: 30000, log }) : {};
  return { retried: probes.length + rest.length, hosts: probes.length, skippedOnDownHosts: rows.length - probes.length - rest.length, first: st1, rest: st2 };
}
