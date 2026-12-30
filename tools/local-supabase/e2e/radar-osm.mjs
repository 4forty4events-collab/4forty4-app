// Radar when OpenStreetMap's servers fail, on a deployed site: Purday's own places stay, the page says so in the
// reader's language, nothing breaks, and it recovers.   ORIGIN=https://... node e2e/radar-osm.mjs   (reads only)
import path from 'node:path'; import { createRequire } from 'node:module'; import { ok, finish } from './lib.mjs';
const { chromium } = createRequire(path.join(process.env.PW_DIR, 'x.js'))('playwright'); const O = process.env.ORIGIN ?? 'https://preview-experience.purday.pages.dev', b = await chromium.launch({ channel: 'chrome' });
const words = {}; for (const l of ['en', 'fr', 'ar']) words[l] = (await import(`file:///${process.cwd().replace(/\\/g, '/')}/../../lib/i18n/strings.${l}.js`)).default.radar;
const head = (s) => s.split(/[:{]/)[0].trim(); const body = JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 36.7535, lon: 3.0585, tags: { name: 'Essai OSM', amenity: 'cafe' } }] });
const cors = { 'access-control-allow-origin': '*' }; const reply = { 504: (r) => r.fulfill({ status: 504, body: 'Gateway Timeout', headers: cors }), hang: () => {}, ok: (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body }) };
for (const l of ['en', 'fr', 'ar']) { const w = words[l]; await Promise.all([['both servers answer 504', '504', '504'], ['both hang', 'hang', 'hang'], ['the first fails, the second answers', '504', 'ok']].map(async ([name, one, two]) => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' }[l], geolocation: { latitude: 36.7538, longitude: 3.0588 }, permissions: ['geolocation'], serviceWorkers: 'block' }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route(/posthog/, (r) => r.fulfill({ status: 200, body: '{}' })); await p.route(/overpass-api\.de/, reply[one]); await p.route(/maps\.mail\.ru/, reply[two]);
  const has = (s, ms) => p.getByText(s).first().waitFor({ timeout: ms }).then(() => true, () => false); const t0 = Date.now(); await p.goto(`${O}/radar`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const count = w.catCount.split('{n}')[1].split('{d}')[0].trim(), many = w.catCount100?.split('{d}')[0].trim(); const places = await Promise.race([has(count, 45000), has(many, 45000)]); const t1 = Date.now() - t0;
  ok(l, `${name}: Purday's own places are there`, places, `${t1} ms`);
  if (two === 'ok') ok(l, `${name}: OpenStreetMap's are added`, await has(/Essai OSM/, 60000)); else ok(l, `${name}: it says so, in the reader's language`, await has(w.osmBusy, 60000), w.osmBusy);
  ok(l, `${name}: still the same page and language, no script errors`, errs.length === 0 && await p.evaluate(() => document.documentElement.lang) === l && p.url().endsWith('/radar'), errs);
  if (one === '504' && two === '504') { await p.screenshot({ path: `.evidence/radar-504-${l}.png` }); await p.unroute(/overpass-api\.de/); await p.route(/overpass-api\.de/, reply.ok); await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('radar_osm')) { const v = JSON.parse(localStorage[k]); v.fetchedAt -= 11 * 60e3; localStorage[k] = JSON.stringify(v); } }); await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }); ok(l, `${name}: ten minutes later it recovers by itself`, await has(/Essai OSM/, 60000)); }
  await c.close(); })); }
await b.close(); finish('radar osm');
