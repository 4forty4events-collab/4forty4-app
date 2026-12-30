import { randomUUID } from 'node:crypto';
// Walks every addressable screen as a guest and signed in, on phone, narrow phone and
// desktop, in three languages. Reports what a user would hit: sideways scroll, controls with
// no name, dead ends with no way back, script errors, raw translation keys, axe violations.
import fs from 'node:fs'; import path from 'node:path';
import { person, close, consoleErrors } from './ui.mjs';
import { seedCatalogue } from './catalogue.mjs';
import { id, ok, finish, psql, evidence, sleep } from './lib.mjs';
seedCatalogue();
const day = (n) => new Date(Date.now() + 3600e3 + n * 864e5).toISOString().slice(0, 10);
psql(`update profiles set is_admin = (id = '${id('ava')}'); delete from events where source_name = 'Essai'; insert into events (title, market, category, start_time, end_time, start_time_known, duration_days, city, destination, venue_id, source_name, price, currency) values
 ('Essai concert', 'DZ', 'music_event', '${day(0)} 23:00+01', null, true, 1, 'Algiers', null, (select id from venues where name like 'Essai Galerie%' limit 1), 'Essai', 1500, 'DZD'), ('Essai trip to Taghit', 'DZ', 'tourism', '${day(3)} 00:00+01', null, false, 3, null, 'Taghit', null, 'Essai', 25000, 'DZD')`);
const venue = psql(`select id from venues where name like 'Essai Café%' limit 1`); const ev = psql(`select id from events where title = 'Essai concert'`); const org = psql(`select id from organiser_directory where status='listed' limit 1`); // An outing with stops: their buttons exist only then.
const gone = () => psql(`delete from collaborative_trips where title = 'Audit with stops'`); gone(); const trip = randomUUID();
psql(`begin; set local session_replication_role = replica; insert into collaborative_trips (id, title, market, start_date, created_by, is_public) values ('${trip}', 'Audit with stops', 'DZ', current_date + 3, '${id('ava')}', false); insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ava')}', 'owner'); insert into trip_items (trip_id, sort_order, start_time, duration_mins, custom_place, added_by, day_date) values ('${trip}', 0, '10:00', 45, '{"name":"First stop"}', '${id('ava')}', current_date + 3), ('${trip}', 1, '11:30', 60, '{"name":"Second stop"}', '${id('ava')}', current_date + 3); commit`);
const PUBLIC = ['/', '/feed', '/outings', '/saved', '/you', '/search', '/now', '/nearby', '/radar', '/events', '/organisers', `/organisers/${org}`, `/p/venue/${venue}`, `/p/event/${ev}`, '/plan', '/blueprints', '/store', '/safety', '/about', '/help', '/settings', '/sign-in'];
const MINE = ['/', '/feed', '/outings', ...(trip ? [`/outings/${trip}`] : []), '/saved', '/you', '/notifications', '/messages', '/calls', '/calendar', '/enquiries', '/settings', '/settings/hidden', '/admin/find-events', `/p/venue/${venue}`, `/p/event/${ev}`, `/u/${id('dan')}`];
const axe = fs.readFileSync(process.env.AXE ?? path.join(process.env.TEMP, 'ev/axe/axe.min.js'), 'utf8'); const report = []; const TABS = ['/', '/feed', '/outings', '/saved', '/you'];
async function look(p, url, tag, { a11y }) {
  const t0 = Date.now(); const n0 = consoleErrors.length; await p.go(url); await p.page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {}); await p.page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 20000 }).catch(() => {}); await sleep(400);
  const r = await p.page.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && !e.closest('[aria-hidden="true"]'); }; const text = document.body.innerText;
    const ctl = [...document.querySelectorAll('button,[role=button],a[href],[role=link],[role=tab],input,textarea')].filter(vis);
    return { chars: text.length, sideways: document.documentElement.scrollWidth - innerWidth, unnamed: [...ctl, ...[...document.querySelectorAll("[tabindex=\"0\"]")].filter(vis)].filter((e) => !(e.getAttribute('aria-label') || e.innerText?.trim() || e.placeholder || e.querySelector('[aria-label]'))).length,
      keys: [...new Set(text.match(/\b[a-z]{2,12}\.[a-z][A-Za-z_]{2,}\b/g) ?? [])].filter((k) => !/\.(test|dz|com|app|net|org|io|life|pro|fr)$/.test(k)).slice(0, 5), clipped: ctl.filter((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.left < innerWidth && b.right > innerWidth + 4 && !e.closest('[style*="overflow-x"]') && ![...function* (n) { while (n) { yield n; n = n.parentElement; } }(e)].some((n) => /auto|scroll/.test(getComputedStyle(n).overflowX)); }).map((e) => (e.getAttribute('aria-label') || e.innerText).slice(0, 30)),
      back: !!document.querySelector('[aria-label="Back"],[aria-label="Go back"],[aria-label^="Retour"],[aria-label*="رجوع"],[aria-label*="الرجوع"],[aria-label*="عودة"],[role=navigation],[role=tablist],nav') || /Back|Retour|رجوع/.test(text), spin: !!document.querySelector('[role=progressbar]') };
  });
  let bad = []; if (a11y) { await p.page.evaluate(axe); bad = await p.page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map((v) => `${v.id}(${v.nodes.length}) ${v.nodes[0].html.slice(0, 160)}`)); }
  const errs = consoleErrors.slice(n0); const row = { tag, url: url.replace(/[0-9a-f-]{36}/, ':id'), ms: Date.now() - t0, ...r, axe: bad, errs }; report.push(row);
  const problems = [r.chars < 20 && 'blank', r.sideways > 1 && `sideways ${r.sideways}`, r.unnamed && `${r.unnamed} unnamed`, r.keys.length && `keys ${r.keys}`, r.clipped.length && `clipped ${r.clipped}`, !r.back && !TABS.includes(url) && url !== '/sign-in' && 'no way back', r.spin && 'still loading', bad.length && `axe ${bad.join(' ; ')}`, errs.length && `errors ${errs}`].filter(Boolean);
  ok(tag, row.url, problems.length === 0, problems.length ? problems.join(' | ') : undefined);
  await p.page.screenshot({ path: path.join(evidence, `a-${tag}-${row.url.replace(/[^\w.-]/g, '_')}.png`) });
}
const guest = async (o) => { const p = await person('ava', 8082, o.desktop, o); await p.ctx.addInitScript(() => localStorage.removeItem('sb-127-auth-token')); return p; };
const runs = [
  ['guest-phone', () => guest({}), PUBLIC, { a11y: true }], ['guest-desktop', () => guest({ desktop: true }), PUBLIC, { a11y: true }], ['me-phone', () => person('ava', 8081), MINE, { a11y: true }], ['me-desktop', () => person('ava', 8081, true), MINE, {}],
  ['me-320', () => person('ava', 8081, false, { viewport: { width: 320, height: 640 } }), MINE, {}], ['guest-320', () => guest({ viewport: { width: 320, height: 640 } }), PUBLIC, {}],
  ['fr-320', () => guest({ viewport: { width: 320, height: 640 }, locale: 'fr-FR' }), PUBLIC, {}], ['ar-phone', () => guest({ locale: 'ar-DZ' }), PUBLIC, {}],
  // with location on, and with results on the page: controls that a visitor without a position never sees
  ...[['here-phone', {}], ['here-desktop', { desktop: true }], ['here-ar', { locale: 'ar-DZ' }]].map(([k, o]) => [k, () => guest(o).then(async (p) => { await p.ctx.grantPermissions(['geolocation']); await p.ctx.setGeolocation({ latitude: 36.7538, longitude: 3.0588 }); return p; }), ['/', '/nearby', '/now', '/radar', '/search?q=dinner%20then%20a%20walk%20tomorrow', '/search?q=caf%C3%A9'], { a11y: true }]),
];
// audit:me-phone,me-320  only those; and one after the other, for a computer short of memory
const only = process.argv[2]?.split(','); if (only) runs.splice(0, runs.length, ...runs.filter(([t]) => only.includes(t))); const side = only ? 1 : 2;
for (let i = 0; i < runs.length; i += side) await Promise.all(runs.slice(i, i + side).map(async ([tag, open, urls, o]) => { const p = await open(); for (const u of urls) await look(p, u, tag, o).catch((e) => ok(tag, u, false, e.message.split('\n')[0])); await p.ctx.close(); }));
fs.writeFileSync(path.join(evidence, 'audit.json'), JSON.stringify(report, null, 1));
await close(); gone(); finish('audit');
