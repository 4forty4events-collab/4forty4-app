// Pictures of chats and calls in French, Arabic and on a desktop, and no English left behind.
import { person, close, consoleErrors } from './ui.mjs'; import { id, ok, finish, psql, sleep } from './lib.mjs';
psql(`update call_settings set enabled = true, video_allowed = true, allowed_kinds = '{direct,group,outing}'`);
const trip = psql(`insert into collaborative_trips (title, created_by, market) values ('Sortie du soir', '${id('ava')}', 'DZ') returning id`).split('\n')[0]; psql(`insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ava')}', 'owner') on conflict do nothing; insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('dan')}', 'editor') on conflict do nothing`);
const URLS = [['dm', `/messages/with/${id('dan')}`], ['chat', `/outings/${trip}`], ['inbox', '/messages'], ['settings', '/settings'], ['outings', '/outings']];
const EN = /\b(Message|Send|Audio call|Video call|Sending|Not sent|Mute|Back|Join|Itinerary|Seen|Today)\b/;
for (const [tag, locale, desk, opt] of [['fr', 'fr-FR', false, { touch: true }], ['ar', 'ar-DZ', false, { touch: true }], ['desk', 'en-GB', true, {}], ['tab', 'en-GB', false, { viewport: { width: 820, height: 1180 } }]]) {
  const p = await person('ava', 8081, desk, { locale, ...opt });
  for (const [n, u] of URLS) { await p.go(u); await p.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}); await sleep(400); if (n === 'chat') { await p.page.getByRole('tab').nth(1).click().catch(() => {}); await sleep(600); }
    const r = await p.page.evaluate(() => ({ side: document.documentElement.scrollWidth - innerWidth, names: [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(' | ') })); const en = locale.startsWith('en') ? null : r.names.match(EN);
    ok(tag, n, r.side <= 1 && (!en || (locale === 'fr-FR' && en[0] === 'Message')), { side: r.side, en: en?.[0] }); await p.shot(`lk-${tag}-${n}`); }
  await p.ctx?.close?.();
}
psql(`delete from collaborative_trips where id = '${trip}'`); ok('page', 'no script errors', consoleErrors.length === 0, consoleErrors); await close(); finish('look');
