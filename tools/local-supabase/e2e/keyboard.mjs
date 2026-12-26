// Typing on a phone. For every place with a field: tap it, let the keyboard up, and check the
// field is visible, nothing got wider, the text is big enough that an iPhone won't zoom in, and
// (in a conversation) that the send button and the newest message are still on screen.
// No browser here has a real on-screen keyboard, so each phone's behaviour is reproduced:
//   ios      the page keeps its size and only visualViewport shrinks
//   android  the page itself shrinks
import { person, close, consoleErrors } from './ui.mjs';
import { seedCatalogue } from './catalogue.mjs';
import { id, ok, finish, psql, sleep } from './lib.mjs';
const [MODE, PART] = (process.argv[2] ?? 'ios-chat').split('-'); const NAME = `Clavier ${MODE} ${PART}`; const W = 390; const H = 844; const KB = 336;
if (!psql(`select 1 from venues where name like 'Essai Café%' limit 1`)) seedCatalogue(); // kept if there: parts run side by side
psql(`delete from collaborative_trips where title = '${NAME}'; delete from group_chats where name = '${NAME}'`);
const trip = psql(`insert into collaborative_trips (title, created_by, start_date) values ('${NAME}', '${id('ava')}', current_date + 3) returning id`).split('\n')[0];
if (PART === 'chat') psql("delete from direct_messages where body like 'line %' or body in ('quick one','lost one','later one')"); psql(`insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ava')}', 'owner'), ('${trip}', '${id('ben')}', 'viewer') on conflict do nothing; insert into trip_messages (trip_id, user_id, body, created_at) select '${trip}', case when g % 2 = 0 then '${id('ava')}'::uuid else '${id('ben')}'::uuid end, 'outing line ' || g, now() - make_interval(mins => 60 - g) from generate_series(1, 30) g`);
if (PART === 'chat') psql(`set session_replication_role = replica; insert into direct_messages (sender_id, recipient_id, body, created_at) select case when g % 2 = 0 then '${id('ava')}'::uuid else '${id('dan')}'::uuid end, case when g % 2 = 0 then '${id('dan')}'::uuid else '${id('ava')}'::uuid end, 'line ' || g, now() - make_interval(secs => 31 - g) from generate_series(1, 30) g`);
const venue = psql(`update venues set contact_phone = '+213555000111' where name like 'Essai Café%'; select id from venues where name like 'Essai Café%' order by id limit 1`);
const p = await person('ava', 8081, false, { touch: true, viewport: { width: W, height: H } }); const P = p.page;
if (MODE === 'ios') await p.ctx.addInitScript(() => {
  const t = new EventTarget(); let kb = 0; Object.assign(t, { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
  Object.defineProperty(t, 'height', { get: () => window.innerHeight - kb }); Object.defineProperty(t, 'width', { get: () => window.innerWidth });
  Object.defineProperty(window, 'visualViewport', { value: t, configurable: true }); window.__kb_set = (n) => { kb = n; t.dispatchEvent(new Event('resize')); };
});
const { data: gid } = await p.client.rpc('create_group', { p_name: NAME, p_members: [id('ben')] });
const up = async () => { if (MODE === 'ios') await P.evaluate((k) => window.__kb_set(k), KB); else await P.setViewportSize({ width: W, height: H - KB }); await sleep(260); };
const down = async () => { await P.evaluate(() => document.activeElement?.blur?.()); if (MODE === 'ios') await P.evaluate(() => window.__kb_set(0)); else await P.setViewportSize({ width: W, height: H }); await sleep(260); };
const LEFT = H - KB;
const FIELDS = 'input:not([type=checkbox]):not([type=file]):not([type=radio]), textarea';
const fields = () => P.evaluate((q) => { let n = 0; document.querySelectorAll('[data-k]').forEach((e) => e.removeAttribute('data-k')); const top = [...document.querySelectorAll('[role=dialog],[aria-modal=true]')].filter((e) => e.getBoundingClientRect().height > 0).pop(); for (const e of (top?.querySelector(q) ? top : document).querySelectorAll(q)) { const b = e.getBoundingClientRect(); if (!b.width || !b.height || e.readOnly || e.disabled || getComputedStyle(e).visibility === 'hidden' || e.closest('[aria-hidden=true]')) continue; e.setAttribute('data-k', n); n += 1; } return n; }, FIELDS);
const look = (i) => P.evaluate(([i2, left]) => { const e = document.querySelector(`[data-k="${i2}"]`); const b = e.getBoundingClientRect(); const c = document.elementFromPoint(b.left + b.width / 2, Math.min(b.bottom - 4, b.top + Math.min(b.height / 2, 20)));
  return { name: e.getAttribute('aria-label') || e.placeholder || '?', top: Math.round(b.top), bottom: Math.round(b.bottom), w: Math.round(b.width), size: parseFloat(getComputedStyle(e).fontSize), covered: !(c === e || e.contains(c) || c?.contains(e)), wide: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth, left, focused: document.activeElement === e }; }, [i, LEFT]);
async function sweep(where, open) {
  try { await open(); } catch (e) { ok(where, 'opens', false, e.message.split('\n')[0]); await p.shot(`k-${MODE}-${where}-stuck`); return; }
  await sleep(700); const n = await fields(); const bad = [];
  if (!n) { ok(where, 'has a field', false); await p.shot(`k-${MODE}-${where}-none`); return; }
  for (let i = 0; i < Math.min(n, 9); i += 1) {
    await P.locator(`[data-k="${i}"]`).focus(); await up(); const r = await look(i); const why = [];
    if (!(r.top >= 0 && r.top < LEFT - 20 && (r.bottom <= LEFT || r.bottom - r.top > LEFT * 0.7))) why.push(`at ${r.top}-${r.bottom} of ${LEFT}`); if (r.covered) why.push('covered'); if (r.size < 16) why.push(`${r.size}px`); if (r.wide > 1) why.push(`wider by ${r.wide}`); if (!r.focused) why.push('lost focus');
    if (why.length) { bad.push(`${r.name}: ${why.join(', ')}`); } if (i === 0 || why.length) await p.shot(`k-${MODE}-${where}${i || ''}`); await down();
  }
  ok(where, `${n} field${n > 1 ? 's' : ''} usable with the keyboard up`, bad.length === 0, bad.length ? bad.join(' | ') : undefined);
}
const B = (n) => P.getByRole('button', { name: n }).filter({ visible: true }).first(); const T = (s) => P.getByText(s).filter({ visible: true }).first();
const composer = () => P.getByRole('textbox').filter({ visible: true }).last();

// Conversations: more than being visible.
if (PART === 'chat') for (const [where, url, last, tab] of [['dm', `/messages/with/${id('dan')}`, 'line 30'], ['group', `/messages/group/${gid}`, null], ['outing', `/outings/${trip}`, 'outing line 30', true]]) {
  await p.go(url); if (tab) { await P.getByRole('tab', { name: /Chat/ }).click(); } await composer().waitFor(); await sleep(1500);
  if (last) ok(where, 'opens at the newest message', await P.getByText(last, { exact: true }).last().isVisible() && (await P.getByText(last, { exact: true }).last().boundingBox()).y < H);
  await sweep(where, async () => {}); await composer().focus(); await up();
  const send = B(/^Send/); const place = async () => ({ box: await composer().boundingBox(), send: await send.boundingBox() }); const a = await place();
  ok(where, 'send is on screen, just above the keyboard', a.send.y + a.send.height <= LEFT && a.send.y + a.send.height > LEFT - 60, a);
  if (last) { const m = await P.getByText(last, { exact: true }).last().boundingBox(); ok(where, 'the newest message is right above the box', m && m.y > 0 && m.y + m.height <= a.box.y && a.box.y - m.y < 160, m); }
  await composer().fill('one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine'); await sleep(200); const g = await place();
  ok(where, 'a long message grows the box, within reason, and send stays', g.box.height > a.box.height + 40 && g.box.height <= 160 && g.send.y + g.send.height <= LEFT && g.box.y > 60, { was: a.box.height, now: g.box.height }); await p.shot(`k-${MODE}-${where}-long`);
  if (last) { const list = last === 'line 30' ? 'line 8' : 'outing line 8'; await P.mouse.move(180, 220); for (let k = 0; k < 12 && !(await P.getByText(list, { exact: true }).first().boundingBox().catch(() => null))?.y > 0; k += 1) { await P.mouse.wheel(0, -160); await sleep(120); } await P.mouse.wheel(0, -160); await P.getByText(list, { exact: true }).first().scrollIntoViewIfNeeded(); await sleep(400); const y1 = (await P.getByText(list, { exact: true }).first().boundingBox()).y;
    const other = where === 'dm' ? 'dan' : 'ben'; psql(where === 'dm' ? `insert into direct_messages (sender_id, recipient_id, body) values ('${id(other)}', '${id('ava')}', 'line new')` : `insert into trip_messages (trip_id, user_id, body) values ('${trip}', '${id(other)}', 'line new')`);
    const pill = await B('New messages').waitFor({ timeout: 8000 }).then(() => true, () => false); const y2 = (await P.getByText(list, { exact: true }).first().boundingBox()).y;
    ok(where, 'reading older messages while typing: nothing jumps, and a button says there is something new', pill && Math.abs(y1 - y2) < 3, { y1, y2 }); await p.shot(`k-${MODE}-${where}-older`); if (pill) await B('New messages').click(); await sleep(500); ok(where, 'which goes to it', await P.getByText('line new', { exact: true }).last().isVisible()); }
  await composer().fill('quick one'); await composer().focus(); await send.click(); await sleep(900);
  ok(where, 'sending keeps the keyboard up and shows the message', await P.evaluate(() => ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName)) && await P.getByText('quick one', { exact: true }).last().isVisible() && (await place()).box.height < 60);
  // offline it waits and goes by itself; refused by the network it stays, with "Try again"
  await p.ctx.setOffline(true); await composer().fill('later one'); await send.click(); const wait = await P.getByText(/^Waiting for a connection/).waitFor({ timeout: 6000 }).then(() => true, () => false); await p.ctx.setOffline(false);
  ok(where, 'offline: the message says it is waiting, then goes by itself', wait && await P.getByText(/^Waiting for a connection/).waitFor({ state: 'detached', timeout: 12000 }).then(() => true, () => false) && await P.getByText('later one', { exact: true }).count() === 1);
  const cut = /rest\/v1\/(direct_messages|group_messages|trip_messages|rpc\/send)/; await P.route(cut, (x) => (x.request().method() === 'POST' ? x.abort() : x.fallback())); await composer().fill('lost one'); await send.click();
  const said = await P.getByText('Not sent.').waitFor({ timeout: 10000 }).then(() => true, () => false); await p.shot(`k-${MODE}-${where}-unsent`); await P.unroute(cut); await B('Try again').click().catch(() => {});
  ok(where, 'a message that did not get through stays, and goes on "Try again"', said && await P.getByText('Not sent.').waitFor({ state: 'detached', timeout: 12000 }).then(() => true, () => false) && await P.getByText('lost one', { exact: true }).count() === 1); await down();
}
if (PART === 'a') {
  await sweep('search', () => p.go('/search')); await sweep('support', () => p.go('/help')); await sweep('plan', () => p.go('/plan')); await sweep('profile', async () => { await p.go('/you'); await T('Bio').waitFor(); });
  await sweep('organisers', () => p.go('/organisers')); await sweep('birthday', async () => { await p.go('/settings'); await P.getByPlaceholder('Day').waitFor(); });
  await sweep('new-outing', async () => { await p.go('/outings'); await B('New outing').click(); });
  await sweep('outing-details', async () => { await p.go(`/outings/${trip}`); await B('Edit name and dates').click(); }); await sweep('budget', async () => { await p.go(`/outings/${trip}`); await B(/budget/i).click(); });
  await sweep('money', async () => { await p.go(`/outings/${trip}`); await P.getByRole('tab', { name: /Money/ }).click(); await B(/Add/).click(); }); await sweep('own-place', async () => { await p.go(`/outings/${trip}`); await B(/Add a place|Add place/).click(); await sleep(400); await B("Add a place Purday doesn't have").click(); });
}
if (PART === 'b') {
  await sweep('new-group', async () => { await p.go('/messages'); await B('New group').click(); }); await sweep('report', async () => { await p.go(`/messages/with/${id('dan')}`); await B('Mute, block or report this person').click(); await sleep(500); await B(/^Report/).click(); });
  await sweep('review', async () => { await p.go(`/p/venue/${venue}`); await sleep(1200); await B('Write a review').click(); }); await sweep('question', async () => { await p.go(`/p/venue/${venue}`); await sleep(1500); }); await sweep('enquiry', async () => { await p.go(`/p/venue/${venue}`); await sleep(1200); await B(/enquiry/i).click(); });
  await sweep('collection', async () => { await p.go('/saved'); await P.getByRole('tab', { name: 'Collections' }).click(); await sleep(500); await B(/collection/i).click(); }); await sweep('suggest', async () => { await p.go('/you'); await T('Suggest a missing place').click(); });
}
ok('page', 'no script errors', consoleErrors.length === 0, consoleErrors.slice(0, 4)); psql(`delete from collaborative_trips where title = '${NAME}'; delete from group_chats where name = '${NAME}'`); if (PART === 'chat') psql(`delete from direct_messages where body like 'line %' or body in ('quick one','lost one','later one')`);
await close(); finish(`keyboard ${MODE} ${PART}`);
