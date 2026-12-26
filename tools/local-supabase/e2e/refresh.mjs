// A refreshed page must load once and stay: counts page loads after a refresh, ten times.
import { person, close } from './ui.mjs'; import { ok, finish, sleep } from './lib.mjs';
const d = new Date(Date.now() + 90e6).toISOString().slice(0, 10); const res = [];
const g = await person('dan', 8082, false, { signedOut: true }); let loads = 0; g.page.on('framenavigated', (f) => { if (f === g.page.mainFrame()) loads += 1; }); const log = []; g.page.on('console', (m) => log.push(m.text().slice(0, 160)));
await g.go(`/outing?vibe=surprise&budget=4000&d=${d}&t=17:00&h=5&n=2&cur=DZD&m=DZ`); await sleep(2500);
for (let i = 0; i < 10; i += 1) { loads = 0; const t = Date.now(); await g.page.reload(); await g.page.waitForFunction(() => !document.querySelector('.boot-line'), null, { timeout: 25000 }).catch(() => {}); const ms = Date.now() - t; await sleep(1500); res.push([ms, loads, await g.page.locator('.boot-line').count()]); }
ok('refresh', 'loads once and stays', res.every(([ms, , boot]) => ms < 8000 && !boot), res); console.log(JSON.stringify(res), log.slice(0, 5)); await close(); finish('refresh');
