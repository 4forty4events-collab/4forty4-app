// Pictures of the deployed preview for a person to judge. Only reads leave the page.
//   ORIGIN=... node e2e/look-preview.mjs <lang> <width> name=path ...
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { chromium } = createRequire(path.join(process.env.PW_DIR, 'x.js'))('playwright'); const [lang, w, ...list] = process.argv.slice(2); const W = +w; fs.mkdirSync('.evidence/preview', { recursive: true });
const RPC = /\/rpc\/(discover\w*|search\w*|list_\w+|get_\w+|live_pulse|outing_card|radar_scan|suggested_explorers|events_\w+)$/;
const b = await chromium.launch({ channel: 'chrome', headless: true }); const ctx = await b.newContext({ viewport: { width: W, height: W < 500 ? 844 : 900 }, hasTouch: W < 500, isMobile: W < 500, timezoneId: 'Africa/Algiers', locale: lang, geolocation: { latitude: 36.7538, longitude: 3.0588 }, permissions: ['geolocation'], serviceWorkers: 'block' });
await ctx.route(/supabase\.co/, (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) || RPC.test(new URL(r.request().url()).pathname) ? r.continue() : r.fulfill({ status: 200, body: 'null', contentType: 'application/json' }))); await ctx.route(/posthog/, (r) => r.fulfill({ status: 200, body: '{}' }));
await ctx.addInitScript((l) => { localStorage.setItem('purday.language', l); localStorage.setItem('app.language', l); }, lang);
await Promise.all(list.map(async (x) => { const i = x.indexOf('='); const name = x.slice(0, i); const [url, down] = x.slice(i + 1).split('@'); const p = await ctx.newPage(); await p.goto(`${process.env.ORIGIN}/${url}`, { timeout: 60000 }); await p.waitForTimeout(9000); if (down) { await p.mouse.move(W / 2, 400); await p.mouse.wheel(0, +down); await p.waitForTimeout(1500); } await p.screenshot({ path: `.evidence/preview/${name}-${W}-${lang}.png` }); await p.close(); }));
await b.close();
