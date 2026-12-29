// The deployed preview on the real database, as a visitor who is not signed in. Nothing can be written: only reads leave the page.
//   ORIGIN=https://... node e2e/preview.mjs <lang>     (from tools/local-supabase; PW_DIR as in run.sh)
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { ok, finish, until } from './lib.mjs';
const { chromium } = createRequire(path.join(process.env.PW_DIR, 'x.js'))('playwright'); const O = process.env.ORIGIN, lang = process.argv[2] ?? 'en', out = '.evidence/preview'; fs.mkdirSync(out, { recursive: true });
const RPC = /\/rpc\/(discover\w*|search\w*|list_\w+|get_\w+|live_pulse|outing_card|radar_scan|suggested_explorers|events_\w+)$/;
const b = await chromium.launch({ channel: 'chrome', headless: true }); const axeFile = path.join(process.env.TEMP ?? '', 'ev/axe/axe.min.js'); const AXE = fs.existsSync(axeFile) ? fs.readFileSync(axeFile, 'utf8') : null; const errors = [], failed = [], blocked = new Set(), external = new Set(); let authorize = null;
const PAGES = ['', 'events', 'search', 'search?q=dinner%20then%20a%20view', 'nearby', 'search?q=d%C3%AEner%20pr%C3%A8s%20du%20m%C3%A9tro', 'now', 'radar', 'plan', 'outings', 'blueprints', 'excursions', 'organisers', 'places/gems', 'feed', 'saved', 'you', 'messages', 'notifications', 'safety', 'store', 'about', 'help', 'sign-in', 'privacy', `p/venue/${process.env.VENUE}`, `p/event/${process.env.EVENT}`, 'join/not-a-real-link', 'p/venue/00000000-0000-0000-0000-000000000000'];
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 500, isMobile: w < 500, timezoneId: 'Africa/Algiers', locale: lang, geolocation: { latitude: 36.7538, longitude: 3.0588 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  await ctx.route(/supabase\.co/, (r) => { const q = r.request(), u = new URL(q.url()); if (/\/auth\/v1\/authorize/.test(u.pathname)) { authorize = u; return r.fulfill({ status: 200, body: 'stopped' }); } if (['GET', 'HEAD', 'OPTIONS'].includes(q.method()) || RPC.test(u.pathname)) return r.continue(); blocked.add(`${q.method()} ${u.pathname}`); return r.fulfill({ status: 403, body: '{}' }); });
  await ctx.route(/posthog/, (r) => r.fulfill({ status: 200, body: '{}' })); // tests must not appear in the owner's visitor figures
  await ctx.addInitScript((l) => { localStorage.setItem('purday.language', l); localStorage.setItem('app.language', l); }, lang);
  const run = async (list, page) => { let at = '';
    page.on('pageerror', (e) => errors.push(`${w} /${at}: ${e.message.slice(0, 160)}`)); page.on('response', (r) => { const u = new URL(r.url()); if (r.status() >= 400 && !blocked.has(`${r.request().method()} ${u.pathname}`)) failed.push(`${r.status()} ${u.host.split('.')[0]}${u.pathname.slice(0, 70)} (on /${at})`); if (!/purday|supabase|posthog/.test(u.host) && u.protocol === 'https:') external.add(u.host); });
    for (const p of list) { at = p; const t = Date.now(); await page.goto(`${O}/${p}`, { waitUntil: 'domcontentloaded', timeout: 45000 }); const text = () => page.evaluate(() => document.body.innerText.trim());
      const full = await until(async () => (await text()).length > 60 && await page.locator('[role=progressbar]').count() === 0, 25000); const ms = Date.now() - t; const s = await text();
      ok('page', `${w} /${p}`, full && !/undefined|\[object|NaN|Something went wrong/.test(s), `${ms} ms, ${s.length} letters${full ? '' : ' STILL LOADING'}`);
      if (AXE) { await page.evaluate(AXE); const bad = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => `${v.id}(${v.nodes.length}) ${v.nodes[0].html.slice(0, 140)}`)); if (bad.length) ok('a11y', `${w} /${p}`, false, bad); }
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) ok('width', `${w} /${p} fits`, false, `${over} px too wide`);
      if (['', 'events', 'radar'].includes(p) || p.startsWith('p/')) { await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/${p.replace(/\W/g, '_').slice(0, 24) || 'home'}-${w}-${lang}.png` }); }
    } };
  const half = Math.ceil(PAGES.length / 2); await Promise.all([run(PAGES.slice(0, half), await ctx.newPage()), run(PAGES.slice(half), await ctx.newPage())]);
  if (lang === 'en') { const page = await ctx.newPage(); await page.goto(`${O}/sign-in`); await page.getByRole('button', { name: /Google/ }).first().click(); await until(() => authorize, 10000); ok('sign-in', `${w} the Google button asks to come back to this preview`, authorize?.searchParams.get('redirect_to')?.startsWith(O), authorize?.searchParams.get('redirect_to')); authorize = null; await page.close(); }
  if (lang === 'ar') { const page = await ctx.newPage(); await page.goto(O); await page.waitForTimeout(3000); ok('arabic', `${w} reads right to left`, await page.evaluate(() => document.documentElement.dir === 'rtl')); }
  await ctx.close();
}
ok('errors', 'no script errors', errors.length === 0, [...new Set(errors)].slice(0, 8)); ok('requests', 'the real database and files refuse nothing', failed.length === 0, [...new Set(failed)].slice(0, 12));
console.log('writes held back:', [...blocked]); console.log('other hosts:', [...external]); await b.close(); finish(`preview ${lang}`);
