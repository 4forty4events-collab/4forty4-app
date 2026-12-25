// Look at one page: node e2e/peek.mjs <who|guest> <url> <width> <file> [ms]
import { person, close } from './ui.mjs'; import { sleep } from './lib.mjs';
const [who, url, w, f, ms = 3000] = process.argv.slice(2); const p = await person(who === 'guest' ? 'ava' : who, 8081, false, { viewport: { width: +w, height: 900 } }); if (who === 'guest') await p.ctx.addInitScript(() => localStorage.removeItem('sb-127-auth-token'));
await p.go(url); await sleep(+ms); console.log(await p.page.evaluate(() => [...document.querySelectorAll('[role=progressbar]')].map((e) => { let n = e; const o = []; for (let i = 0; i < 6 && n; i += 1) { const b = n.getBoundingClientRect(); o.push(`${Math.round(b.top)},${Math.round(b.height)}`); n = n.parentElement; } return o.join(' < ') + ' | ' + (e.parentElement?.parentElement?.parentElement?.innerText ?? '').slice(0, 80); })));
await p.page.screenshot({ path: f, fullPage: true }); await close();
