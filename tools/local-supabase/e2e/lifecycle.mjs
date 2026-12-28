// The minute an event ends: before it, on every public list; after it, on none, by itself. Its page
// still opens and says it is over, and its organiser keeps it.  About a minute and a half.
import { person, close, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, until, sleep } from './lib.mjs';
const T = 'Lifecycle probe'; const D = 'Lifecycle all day'; const X = 'Lifecycle cancelled';
psql(`delete from events where title like 'Lifecycle%'; delete from organiser_directory where name='Lifecycle organiser'`);
const [venue, lat, lng] = psql(`select id||'|'||latitude||'|'||longitude from venues where market='DZ' and not is_stub and location is not null limit 1`).split('|');
const org = psql(`insert into organiser_directory (name, market) values ('Lifecycle organiser', 'DZ') returning id`).split('\n')[0];
const add = (t, start, end, known, status = 'scheduled') => psql(`insert into events (title, venue_id, category, market, start_time, end_time, start_time_known, status, organiser_id, organiser_name, created_by) values ('${t}', '${venue}', 'culture', 'DZ', ${start}, ${end}, ${known}, '${status}', '${org}', 'Lifecycle organiser', '${id('ava')}') returning id`).split('\n')[0];
const probe = add(T, `now() - interval '2 hours'`, `now() + interval '55 seconds'`, true); const ends = Date.now() + 55e3;
add(D, `date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'`, 'null', false); add(X, `now() - interval '1 hour'`, `now() + interval '3 hours'`, true, 'cancelled');
const dan = await person('dan', 8082); const c = dan.client;
const lists = async () => { const now = new Date().toISOString(); const names = (r) => { if (r.error) throw new Error(r.error.message); return r.data.map((x) => x.item?.title ?? x.title ?? x.name); };
  const [discover, search, radar, organiser, facets] = await Promise.all([c.rpc('discover', { p_market: 'DZ', p_kinds: ['event'] }), c.rpc('discover', { p_market: 'DZ', p_text: 'lifecycle', p_kinds: ['event'] }), c.rpc('radar_scan', { p_lat: +lat, p_lng: +lng, p_radius_m: 1500 }), c.from('events').select('title').eq('organiser_id', org).gte('visible_until', now), c.from('events').select('title').eq('market', 'DZ').gt('visible_until', now)]);
  return { discover: names(discover), search: names(search), radar: names(radar), organiser: names(organiser), facets: names(facets) }; };
const before = await lists(); for (const [k, v] of Object.entries(before)) ok('before', `${k} has it`, v.includes(T), v.slice(0, 6));
for (const k of ['discover', 'radar']) { ok('all day', `${k} keeps an event with only a date all day`, before[k].includes(D)); }
ok('cancelled', 'a cancelled event is not on Radar', !before.radar.includes(X));
await dan.go('/events'); ok('before', 'the open Events page shows it', await dan.sees(T, 15000));
await sleep(Math.max(0, ends - Date.now()) + 2500);
const after = await lists(); for (const [k, v] of Object.entries(after)) ok('after', `${k} has let it go`, !v.includes(T));
ok('after', 'the page that was open lets it go without a refresh', await until(async () => await dan.text(T).count() === 0, 65000).then((x) => !!x, () => false));
for (const u of ['/', '/feed', '/events', '/excursions']) { await dan.go(u); await sleep(2500); ok('after', `not on ${u}`, await dan.text(T).count() === 0); }
await dan.go(`/p/event/${probe}`); await dan.sees(T); ok('history', 'its own page still opens and says it is over', await dan.sees('Ended')); await dan.shot('lifecycle-over');
ok('history', 'and no longer offers to be added to an outing', await dan.btn('Add to outing').count() === 0); ok('history', 'the row is untouched', psql(`select count(*) from events where id='${probe}'`) === '1');
ok('history', 'the organiser has it among past events', (await c.from('events').select('title').eq('organiser_id', org).lt('visible_until', new Date().toISOString())).data.some((e) => e.title === T));
const errs = consoleErrors; ok('quiet', 'no page errors', !errs.length, errs);
psql(`delete from events where title like 'Lifecycle%'; delete from organiser_directory where name='Lifecycle organiser'`); await close(); finish('lifecycle suite');
