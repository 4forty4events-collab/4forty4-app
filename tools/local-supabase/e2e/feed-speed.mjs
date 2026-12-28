// The Feed, before and after: requests to the database, their size, and when the first event is on
// screen.  node e2e/feed-speed.mjs <base> <runs>     Guest, reads only.
import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(path.join(process.env.PW_DIR, 'x.js'))('playwright'); const [base, runs = 3] = process.argv.slice(2); const b = await chromium.launch({ channel: 'chrome', headless: true }); const all = [];
for (let i = 0; i < +runs; i += 1) for (const width of [390, 1440]) {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, timezoneId: 'Africa/Algiers', locale: 'en' }); const page = await ctx.newPage(); let n = 0; let bytes = 0; const urls = [];
  await ctx.route(/supabase\.co/, (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) || /\/rpc\/(discover|list_open_outings|live_pulse|suggested_explorers)$/.test(new URL(r.request().url()).pathname) ? r.continue() : r.fulfill({ status: 403, body: '{}' })));
  page.on('response', async (r) => { if (!/supabase\.co/.test(r.url()) || r.request().method() === 'OPTIONS') return; n += 1; urls.push(new URL(r.url()).pathname.split('/').pop()); try { bytes += (await r.body()).length; } catch { /* gone */ } });
  await page.goto(`${base}/about`, { waitUntil: 'load' }); await page.goto(`${base}/feed`, { waitUntil: 'load' }); await page.waitForTimeout(2500); n = 0; bytes = 0; urls.length = 0; // the app itself is now cached
  const t = Date.now(); await page.goto(`${base}/feed`, { waitUntil: 'domcontentloaded' }); const first = await page.waitForFunction(() => /Happening now|This week/i.test(document.body.innerText), null, { timeout: 25000 }).then(() => Date.now() - t, () => null); const done = await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 20000 }).then(() => Date.now() - t, () => null); await page.waitForTimeout(1500);
  all.push({ width, first, done, n, kb: Math.round(bytes / 1024) }); if (!i) console.log(width, urls.join(' ')); await ctx.close();
}
const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1]; for (const w of [390, 1440]) { const r = all.filter((x) => x.width === w); console.log(`${base} ${w}: first event ${mid(r.map((x) => x.first))} ms, settled ${mid(r.map((x) => x.done))} ms, ${mid(r.map((x) => x.n))} database requests, ${mid(r.map((x) => x.kb))} kB`); } await b.close();
