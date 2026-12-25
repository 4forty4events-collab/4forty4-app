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
const { extractEvents } = mod.exports;

const [venuesPath, outDir = 'tools/discovery/data/events'] = process.argv.slice(2);
const venues = JSON.parse(fs.readFileSync(venuesPath, 'utf8'));
const get = (url) => new Promise((resolve) => execFile('curl', ['-sL', '--connect-timeout', '15', '--max-time', '30', '--max-filesize', '5000000', '-A', 'Mozilla/5.0 (Purday event check)', url], { maxBuffer: 20e6 }, (e, out) => resolve(e ? '' : out)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (v) => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
// Category from what the page says: several days = a trip (tourism), music types = music;
// otherwise culture. City is left empty: a venue's events are not always in its city.
const days = (e) => (e.endTime ? Math.round((Date.parse(e.endTime) - Date.parse(e.startTime)) / 864e5) : 0);
const category = (e) => (days(e) >= 2 ? 'tourism' : /Music/i.test(e.type) ? 'music_event' : 'culture');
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
  const home = await get(site);
  const pages = home ? [site, ...agendaLinks(home, site)] : [];
  const found = [];
  for (const [j, p] of pages.entries()) {
    const html = j === 0 ? home : await get(p);
    for (const e of extractEvents(html, { pageUrl: p })) found.push(e);
  }
  const host = (() => { try { return new URL(site).host.replace(/^www\./, ''); } catch { return null; } })();
  report.push({ id: v.id, name: v.name, site, fetched: !!home, pages: pages.length, events: found.length, cancelled: found.filter((e) => e.status !== 'scheduled').length });
  for (const e of found) if (e.status === 'scheduled') rows.push({ v, e, host });
  if ((i + 1) % 25 === 0) console.log(`${i + 1}/${venues.length} sites, ${rows.length} events so far`);
  await sleep(800);
}

fs.mkdirSync(outDir, { recursive: true });
const lines = [
  `-- generated ${new Date().toISOString()}: ${rows.length} upcoming events from ${report.filter((r) => r.events).length} venue websites (of ${venues.length} checked)`,
  '-- review before running; insert-only, re-runs never duplicate (source_url, start_time)',
  'begin;',
  ...rows.map(({ v, e, host }) => `insert into public.events (venue_id, title, description, category, cover_image_url, start_time, end_time, duration_days, price, currency, is_free, market, source_url, source_name)
values (${sql(v.id)}, ${sql(e.title)}, ${sql(e.description)}, ${sql(category(e))}, ${sql(e.image)}, ${sql(e.startTime)}, ${sql(e.endTime)}, ${days(e) >= 2 ? days(e) : 'null'}, ${e.price ?? 'null'}, ${sql(e.currency)}, ${e.isFree == null ? 'null' : e.isFree}, 'DZ', ${sql(e.sourceUrl)}, ${sql(host)})
on conflict (source_url, start_time) where source_url is not null do nothing;`),
  'commit;',
];
fs.writeFileSync(path.join(outDir, 'events-sites.sql'), lines.join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'events-sites-report.json'), JSON.stringify(report, null, 1));
console.log(`done: ${venues.length} sites, ${report.filter((r) => r.fetched).length} answered, ${report.filter((r) => r.events).length} with events, ${rows.length} upcoming rows written`);
