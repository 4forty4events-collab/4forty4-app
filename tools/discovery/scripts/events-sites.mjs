// Upcoming events that venues announce on their OWN websites, read from schema.org JSON-LD
// (lib/events/jsonld.js). First-party only: the venue's homepage plus at most three of its
// own agenda/programme pages linked from it. One request at a time, a pause between sites.
//
//   node tools/discovery/scripts/events-sites.mjs <venues.json> <out-dir>
//     venues.json: [{ "id": "...", "name": "...", "website": "https://..." }, ...]
//     writes <out-dir>/events-sites.sql (insert-only, for review; never run automatically)
//            <out-dir>/events-sites-report.json (every site: fetched, pages, events found)
//
// Rows keep their provenance (source_url = the event page, source_name = the site's host).
// Cancelled or postponed events are reported but not inserted until events.status exists
// (migration 20261225170000_event_status.sql), so nothing is listed as on when it is not.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const babel = createRequire(path.join(here, '../../../noop.js'))('@babel/core');
const src = path.join(here, '../../../lib/events/jsonld.js');
const { code } = babel.transformFileSync(src, { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] });
const mod = { exports: {} }; new Function('module', 'exports', code)(mod, mod.exports);
const { extractEvents, startConflict } = mod.exports;

const [venuesPath, outDir = 'tools/discovery/data/events'] = process.argv.slice(2);
const venues = JSON.parse(fs.readFileSync(venuesPath, 'utf8'));
// Returns the page and the address it finally resolved to (after redirects), so the stored
// source_url is the canonical page and re-runs match it.
const MARK = '\n__PURDAY_FINAL_URL__ ';
const get = (url) => new Promise((resolve) => execFile('curl', ['-sL', '--connect-timeout', '15', '--max-time', '30', '--max-filesize', '5000000', '-A', 'Mozilla/5.0 (Purday event check)', '-w', `${MARK}%{url_effective}`, url], { maxBuffer: 20e6 }, (e, out) => {
  if (e || !out) return resolve({ html: '', url });
  const i = out.lastIndexOf(MARK);
  resolve(i < 0 ? { html: out, url } : { html: out.slice(0, i), url: out.slice(i + MARK.length).trim() || url });
}));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (v) => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
// Category from what the page says: 36 h or longer = a trip (tourism), music types = music;
// otherwise culture. A trip's length is its calendar days in Algiers time, first and last
// day included (a night departure on the 31st back on the 7th = 8 days, as programmes count).
// events.duration_days is NOT NULL (default 1), so single-day events write 1, never null.
// City is the town the page names for the event; when it names none, null is written so
// the column default ('Algiers') is not silently claimed.
const HOUR = 3600e3;
const algDay = (ms) => Math.floor((ms + HOUR) / (24 * HOUR));
const isTrip = (e) => !!e.endTime && Date.parse(e.endTime) - Date.parse(e.startTime) >= 36 * HOUR;
const days = (e) => (isTrip(e) ? algDay(Date.parse(e.endTime) - 1) - algDay(Date.parse(e.startTime)) + 1 : 1);
const category = (e) => (isTrip(e) ? 'tourism' : /Music/i.test(e.type) ? 'music_event' : 'culture');
const city = (e) => (e.locality ? e.locality.replace(/\s+/g, ' ').trim() : null);
const AGENDA = /agenda|event|evenement|événement|programme|program|concert|spectacle|soiree|soirée|calendar|calendrier/i;

function agendaLinks(html, base) {
  const out = new Set();
  let host;
  try { host = new URL(base).host; } catch { return []; }
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1], base);
      if (u.host === host && AGENDA.test(u.pathname) && /^https?:$/.test(u.protocol)) out.add(u.href.split('#')[0]);
    } catch { /* not a link */ }
    if (out.size >= 3) break;
  }
  return [...out];
}

const report = []; const rows = [];
for (const [i, v] of venues.entries()) {
  const site = /^https?:\/\//.test(v.website) ? v.website : `https://${v.website}`;
  const homeRes = await get(site);
  const home = homeRes.html;
  const pages = home ? [homeRes.url, ...agendaLinks(home, homeRes.url)] : [];
  const found = [];
  const now = Date.now();
  for (const [j, p] of pages.entries()) {
    const res = j === 0 ? homeRes : await get(p);
    for (const e of extractEvents(res.html, { pageUrl: res.url, now })) {
      // a stated url on the same page is resolved against where the page really lives
      try { e.sourceUrl = new URL(e.sourceUrl, res.url).href; } catch { e.sourceUrl = res.url; }
      found.push(e);
    }
  }
  const host = (() => { try { return new URL(homeRes.url || site).host.replace(/^www\./, ''); } catch { return null; } })();
  // Listed only if it is still to come, still on, still bookable and consistent: a departure
  // that has left, a cancelled or sold-out date, or a page whose own text states a different
  // start time than its structured data, is reported for review, not inserted.
  for (const e of found) e.conflict = startConflict(e);
  const started = found.filter((e) => Date.parse(e.startTime) <= now);
  const soldOut = found.filter((e) => e.soldOut);
  report.push({ id: v.id, name: v.name, site, fetched: !!home, pages: pages.length, events: found.length,
    cancelled: found.filter((e) => e.status !== 'scheduled').length, started: started.length, soldOut: soldOut.length,
    held: found.filter((e) => e.status !== 'scheduled' || Date.parse(e.startTime) <= now || e.soldOut || e.conflict).map((e) => ({
      start: e.startTime, status: e.status, soldOut: e.soldOut, started: Date.parse(e.startTime) <= now, timeConflict: e.conflict })) });
  for (const e of found) if (e.status === 'scheduled' && Date.parse(e.startTime) > now && !e.soldOut && !e.conflict) rows.push({ v, e, host });
  if ((i + 1) % 25 === 0) console.log(`${i + 1}/${venues.length} sites, ${rows.length} events so far`);
  await sleep(800);
}

fs.mkdirSync(outDir, { recursive: true });
const lines = [
  `-- generated ${new Date().toISOString()}: ${rows.length} upcoming events from ${report.filter((r) => r.events).length} venue websites (of ${venues.length} checked)`,
  '-- review before running; insert-only, re-runs never duplicate (source_url, start_time)',
  'begin;',
  ...rows.map(({ v, e, host }) => `insert into public.events (venue_id, title, description, category, cover_image_url, start_time, end_time, duration_days, price, currency, is_free, city, market, source_url, source_name)
values (${sql(v.id)}, ${sql(e.title)}, ${sql(e.description)}, ${sql(category(e))}, ${sql(e.image)}, ${sql(e.startTime)}, ${sql(e.endTime)}, ${days(e)}, ${e.price ?? 'null'}, ${sql(e.currency)}, ${e.isFree == null ? 'null' : e.isFree}, ${sql(city(e))}, 'DZ', ${sql(e.sourceUrl)}, ${sql(host)})
on conflict (source_url, start_time) where source_url is not null do nothing;`),
  'commit;',
];
fs.writeFileSync(path.join(outDir, 'events-sites.sql'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'events-sites-report.json'), JSON.stringify(report, null, 1));
console.log(`done: ${venues.length} sites, ${report.filter((r) => r.fetched).length} answered, ${report.filter((r) => r.events).length} with events, ${rows.length} upcoming rows written`);
