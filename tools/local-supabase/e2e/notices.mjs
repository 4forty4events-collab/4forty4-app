// People who saved an event hear once when it changes; others hear nothing. And: a wrong address
// says so, an old automatic address still opens, a refresh keeps the page.
import { person, close, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, sleep } from './lib.mjs';
const T = 'Notice probe'; const wipe = () => psql(`delete from notifications where title like '%${T}%'; delete from events where title='${T}'`); wipe();
const venue = psql(`select id from venues where market='DZ' and not is_stub limit 1`);
const mk = (start) => psql(`insert into events (title, venue_id, category, market, start_time, start_time_known, created_by) values ('${T}', '${venue}', 'culture', 'DZ', ${start}, false, '${id('ava')}') returning id`).split('\n')[0];
const day = (n) => `(date_trunc('day', now() at time zone 'Africa/Algiers') + interval '${n} days') at time zone 'Africa/Algiers'`; const ev = mk(day(5));
psql(`insert into user_settings (user_id) values ('${id('dan')}'), ('${id('ava')}') on conflict do nothing; update user_settings set notify_event_reminders = true where user_id = '${id('dan')}'; delete from saved_items where event_id='${ev}'; insert into saved_items (user_id, event_id) values ('${id('dan')}', '${ev}')`);
const got = (e = ev) => psql(`select user_id||' '||(payload->>'change') from notifications where event_id='${e}' and type='event_change' order by created_at`).split('\n').filter(Boolean); const only = (c) => got().length === 1 && got()[0] === `${id('dan')} ${c}`;
psql(`update events set description='edited' where id='${ev}'`); ok('notice', 'an edit that changes neither says nothing', got().length === 0);
psql(`update events set start_time = start_time + interval '20 hours', start_time_known = true where id='${ev}'`); ok('notice', 'learning the hour of the same day is not a move', got().length === 0, got());
psql(`update events set start_time = ${day(8)}, start_time_known = false where id='${ev}'`); ok('notice', 'a new day: one notice, to the person who saved it', only('moved'), got());
psql(`update events set status='cancelled' where id='${ev}'`); ok('notice', 'cancelled replaces the unread one', only('cancelled'), got());
psql(`update events set status='cancelled' where id='${ev}'`); ok('notice', 'the same again adds nothing', only('cancelled'));
const dan = await person('dan', 8082); await dan.go('/notifications'); ok('screen', 'it reads in words', await dan.sees(`Cancelled: ${T}`, 12000)); await dan.shot('notices');
psql(`update user_settings set notify_event_reminders=false where user_id='${id('dan')}'; update events set status='scheduled' where id='${ev}'`); ok('notice', 'nothing for someone who switched reminders off', got().length === 0, got());
const past = mk(day(-9)); psql(`update user_settings set notify_event_reminders=true where user_id='${id('dan')}'; insert into saved_items (user_id, event_id) values ('${id('dan')}', '${past}'); update events set status='cancelled' where id='${past}'`); ok('notice', 'nothing about an event already over', got(past).length === 0);
const body = () => dan.page.locator('body').innerText(); const at = () => new URL(dan.page.url()).pathname;
await dan.go('/no/such/page'); ok('address', 'a wrong address says so', await dan.sees('There is no page at this address', 8000)); await dan.shot('lost'); await dan.page.getByText('Go to Discover', { exact: true }).click(); await sleep(2000); ok('address', 'and leads back to Discover', at() === '/', at());
for (const [u, not] of [['/Plans', 1], ['/plans', 1], ['/tonight', 1], ['/organiser-tools', 1], ['/outings', 1], ['/u/' + id('ava'), 1], ['/sign-in', 1], ['/settings?x=1', 1]]) { await dan.go(u); await sleep(1200); const a = await body(); await dan.page.reload(); await sleep(1500); const b = await body(); ok('address', `${u} opens, and again after a refresh`, not && ![a, b].some((x) => /no page at this address/.test(x)) && b.length > 20, b.slice(0, 60)); }
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 4)); wipe(); await close(); finish('notices suite');
