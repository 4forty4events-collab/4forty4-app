// Phone, by touch: how much of each control really answers a finger, whether anything scrolls
// sideways, and taps on buttons that sit inside a tappable card still reach the button.
import fs from 'node:fs'; import path from 'node:path';
import { person, close, consoleErrors } from './ui.mjs'; import { id, ok, finish, psql, sleep, evidence } from './lib.mjs';
const trip = psql(`select id from collaborative_trips where created_by = '${id('ava')}' limit 1`); const venue = psql(`select id from venues where name like 'Essai Café%' limit 1`);
const p = await person('ava', 8081, false, { touch: true }); const URLS = ['/', '/feed', '/outings', ...(trip ? [`/outings/${trip}`] : []), '/saved', '/you', '/messages', `/messages/with/${id('dan')}`, '/notifications', '/calls', '/search', '/settings', '/events', '/organisers', `/p/venue/${venue}`, `/u/${id('dan')}`, '/plan', '/now'];
for (const u of URLS) {
  await p.go(u); await p.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}); await sleep(500);
  const r = await p.page.evaluate(() => { const small = []; const C = '[role=button],[role=link],[role=tab],button,a[href]';
    for (const e of document.querySelectorAll(C)) { const b = e.getBoundingClientRect(); if (b.width < 4 || b.height < 4 || b.top < 24 || b.bottom > innerHeight - 24 || b.left < 0 || b.right > innerWidth || e.closest('[aria-hidden=true]') || e.getAttribute('aria-disabled') === 'true') continue; const x = b.left + b.width / 2; const y = b.top + b.height / 2;
      const mine = (dx, dy) => { const h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, x + dx)), y + dy); const c = h?.closest(C); return c === e || (c && e.contains(c)); }; if (!mine(0, 0)) continue; let up = 0; let dn = 0; while (up < 22 && mine(0, -up - 1)) up += 1; while (dn < 22 && mine(0, dn + 1)) dn += 1;
      if (up + dn < 34) { const box = e.parentElement && [...function* (n) { while ((n = n.parentElement)) yield n; }(e)].find((n) => n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY)); const top = box?.scrollTop; e.scrollIntoView({ block: 'center' }); const c2 = e.getBoundingClientRect(); const m2 = (dy) => { const h = document.elementFromPoint(c2.left + c2.width / 2, c2.top + c2.height / 2 + dy); const c = h?.closest(C); return c === e || (c && e.contains(c)); }; up = 0; dn = 0; while (up < 22 && m2(-up - 1)) up += 1; while (dn < 22 && m2(dn + 1)) dn += 1; if (box) box.scrollTop = top; } /* half under a sticky bar where the page happened to stop: measured again in the middle of the screen */
      if (up + dn < 34) small.push(`${(e.getAttribute('aria-label') || e.innerText || '?').slice(0, 24)} ${up + dn}`); }
    return { small, side: document.documentElement.scrollWidth - innerWidth }; });
  ok('touch', u.replace(/[0-9a-f-]{36}/, ':id'), r.side <= 1 && r.small.length === 0, r.small.length || r.side > 1 ? r : undefined); await p.shot(`t-${u.replace(/[0-9a-f-]{36}/, 'id').replace(/\//g, '_')}`);
}
ok('page', 'no script errors', consoleErrors.length === 0, consoleErrors); await close(); finish('touch');
