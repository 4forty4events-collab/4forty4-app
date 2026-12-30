// The Outings page on a slow phone: nothing under the finger may move while the page fills in.
// Every answer is held back by a different time, in several orders, and the browser's own layout-shift
// record plus the position of each outing are watched. Then a tap is made the moment the row shows.
import { person, close, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, sleep } from './lib.mjs';
const PIC = 'http://localhost:8081/icons/icon-192.png';
psql(`delete from events where title like 'Calme %'; delete from venues where name like 'Calme %'; delete from collaborative_trips where title like 'Calme %' or title like 'Chat test%' or title like 'Clavier %' or title like 'Audit %' or title ~ '^Outing [a-z0-9]{8}$'`); // other suites' outings would push the row off the screen
psql(`insert into venues (name, market, category, city, latitude, longitude, cover_image_url) values ('Calme Musée', 'DZ', 'culture', 'Algiers', 36.76, 3.05, '${PIC}'), ('Calme Café', 'DZ', 'cafe', 'Algiers', 36.761, 3.051, '${PIC}');
insert into events (title, market, category, start_time, duration_days, city, destination, source_name, source_url) values ('Calme Dunes de Taghit', 'DZ', 'outdoor', now() + interval '6 days', 4, 'Algiers', 'Taghit', 'x', 'https://x.example/1')`);
const { data } = await (await import('./lib.mjs')).signIn('ben').then((c) => c.rpc('create_group_trip', { p_title: 'Calme sortie', p_market: 'DZ' })); const trip = (Array.isArray(data) ? data[0] : data).id;
const { data: d2 } = await (await import('./lib.mjs')).signIn('ben').then((c) => c.rpc('create_group_trip', { p_title: 'Calme plus tard', p_market: 'DZ' })); const trip2 = (Array.isArray(d2) ? d2[0] : d2).id;
psql(`update collaborative_trips set start_date = current_date + 2 where id = '${trip}'; update collaborative_trips set start_date = current_date + 9 where id = '${trip2}'; insert into trip_items (trip_id, venue_id, sort_order, added_by) select t, v.id, row_number() over (), '${id('ben')}' from venues v, unnest(array['${trip}','${trip2}']::uuid[]) t where v.name like 'Calme %'; insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('dan')}', 'editor') on conflict do nothing;`);
const ORDERS = [['trips', 'items', 'events', 'open'], ['open', 'events', 'items', 'trips'], ['trips', 'open', 'events', 'items'], ['events', 'trips', 'items', 'open'], ['trips', 'open', 'items', 'events', 'very slow']]; // the last: pictures and events arrive after the page stopped waiting for them
const kind = (u) => (/list_open_outings/.test(u) ? 'open' : /\/events\?/.test(u) ? 'events' : /trip_items|trip_participants\?.*trip_id=in/.test(u) ? 'items' : /trip_participants|collaborative_trips/.test(u) ? 'trips' : null);
const tag = process.argv[2] ?? '';
for (const [i, order] of ORDERS.entries()) {
  const p = await person('ben', 8081, false, { touch: true });
  await p.ctx.route(/\/rest\/v1\//, async (r) => { const k = kind(r.request().url()); if (k) await sleep(order[4] ? { trips: 400, open: 900, items: 5600, events: 7000 }[k] : 250 + order.indexOf(k) * 450); await r.fallback(); });
  await p.page.addInitScript(() => { window.__s = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__s.push({ v: e.value, at: Math.round(e.startTime), who: (e.sources ?? []).slice(0, 3).map((x) => `${(x.node?.innerText ?? x.node?.nodeName ?? '').slice(0, 24)} ${Math.round(x.previousRect.y)}>${Math.round(x.currentRect.y)}`) }))).observe({ type: 'layout-shift', buffered: true });
    window.__y = {}; const w = () => { document.querySelectorAll('[role=button]').forEach((b) => { const t = b.innerText?.match(/Calme (sortie|plus tard|Dunes)/)?.[0]; if (!t) return; const r = b.getBoundingClientRect(); if (!r.height) return; (window.__y[t] ??= []).push(Math.round(r.y)); }); requestAnimationFrame(w); }; requestAnimationFrame(w); });
  await p.go('/outings'); const row = p.page.getByRole('button', { name: /Calme plus tard/ }).first(); await row.waitFor(); await sleep(order[4] ? 6000 : 3200);
  const s = await p.page.evaluate(() => ({ s: window.__s, y: Object.fromEntries(Object.entries(window.__y).map(([k, v]) => [k, Math.max(...v) - Math.min(...v)])) }));
  const sum = s.s.reduce((a, x) => a + x.v, 0); const moved = Math.max(...Object.values(s.y)); // Appear slides a new row up a few pixels: that is the row itself arriving
  ok('still', `answers in the order ${order.join(', ')}: nothing already shown moves`, moved <= 16 && sum < 0.02, { shift: Number(sum.toFixed(3)), movedPx: s.y, worst: s.s.sort((a, b) => b.v - a.v)[0]?.who });
  if (i === 0) await p.shot(`steady${tag}`);
  // the tap that used to miss: at the first moment the row exists, with a finger, no waiting
  await p.go('/outings'); await row.waitFor(); const b = await row.boundingBox(); await sleep(350); const under = await p.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return [e?.closest('[role=button],#boot')?.innerText?.slice(0, 40) ?? e?.tagName, Math.round(y), innerHeight]; }, [b.x + 60, b.y + 40]); await p.page.touchscreen.tap(b.x + 60, b.y + 40);
  ok('tap', 'a tap aimed the moment the row shows opens that outing', await p.page.waitForURL(new RegExp(trip2), { timeout: 5000 }).then(() => true, () => false), { at: new URL(p.page.url()).pathname, under }); await p.ctx.close();
}
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 3));
psql(`delete from collaborative_trips where title like 'Calme %'; delete from events where title like 'Calme %'; delete from venues where name like 'Calme %'`);
await close(); finish('steady page');
