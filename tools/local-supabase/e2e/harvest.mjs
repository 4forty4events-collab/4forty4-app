// Finding events, end to end: a small organiser site on this machine, the real function, the
// real dashboard, and another person's Events page. Also who may use it, and what it refuses.
import http from 'node:http';
import { person, close, outside, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, signIn, newClient } from './lib.mjs';
const day = (n) => new Date(Date.now() + 3600e3 + n * 864e5).toISOString().slice(0, 10); const dmy = (n) => day(n).split('-').reverse().join('/');
let cancelled = false; let price = '1 500'; const hits = [];
const ld = (o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Event', ...o })}</script>`;
const pages = {
  '/robots.txt': () => 'User-agent: *\nDisallow: /prive/',
  '/agenda': () => `<a href="/e/chaabi">Nuit chaabi au Bastion</a> ${dmy(6)}, 20h30 — ${price} DA <a href="/e/djanet">Trip to Djanet</a> ${dmy(9)} 5 jours / 4 nuits 45 000 DA <a href="/e/vieux">Vieux concert</a> ${dmy(-40)} <a href="/e/annule">Soirée annulée du port</a> ${dmy(7)} ANNULÉ <a href="/e/clash">Gala de printemps</a> ${dmy(12)}`,
  '/e/chaabi': () => `<h1>Nuit chaabi au Bastion</h1><p>${dmy(6)} de 20h30 à 23h30</p><p>Bastion 23, Alger</p><p>${price} DA</p>${cancelled ? '<p>ANNULÉ</p>' : ''}` + ld({ name: 'Nuit chaabi au Bastion', startDate: `${day(6)}T20:30`, endDate: `${day(6)}T23:30`, eventStatus: cancelled ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled', location: { name: 'Bastion 23', address: { addressLocality: 'Alger' } }, offers: { price: price.replace(' ', ''), priceCurrency: 'DZD' } }),
  '/e/djanet': () => `<h1>Trip to Djanet</h1><p>5 jours / 4 nuits</p><p>Départ : ${dmy(9)}</p><p>Retour : ${dmy(13)}</p><p>Prix : 45 000 DA</p>`, '/e/annule': () => `<h1>Soirée annulée du port</h1> ${dmy(7)} ANNULÉ`, '/e/clash': () => ld({ name: 'Gala de printemps', startDate: `${day(13)}T19:00` }),
  '/prive/agenda': () => 'secret', '/loin': null,
};
const site = http.createServer((q, r) => { hits.push(q.url); if (q.url === '/loin') { r.writeHead(302, { location: 'http://127.0.0.1:54321/rest/v1/' }); return r.end(); } const p = pages[q.url]; r.writeHead(p ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }); r.end(p ? p() : 'no'); }).listen(9110, '127.0.0.1');
const base = 'http://127.0.0.1:9110';
psql(`update profiles set is_admin = (id = '${id('ava')}'); delete from events; delete from event_finds; delete from event_scans; delete from organiser_directory where name like 'Test %';
insert into organiser_directory (name, kind, city, website, scan_urls, status) values ('Test Bastion Prod', 'promoter', 'Algiers', '${base}', '{${base}/agenda}', 'listed'), ('Test Private', 'other', null, 'http://a-private.example', '{${base}/prive/agenda}', 'listed'), ('Test Redirect', 'other', null, 'http://a-redirect.example', '{${base}/loin}', 'listed'), ('Test Hidden', 'other', null, 'http://a-hidden.example', '{}', 'unverified');`);
const oid = (n) => psql(`select id from organiser_directory where name = 'Test ${n}'`);
const dan = await signIn('dan'); const anon = newClient(); const avaC = await signIn('ava');
const fn = async (c, body) => { const r = await fetch('http://127.0.0.1:9103/', { method: 'POST', headers: { 'content-type': 'application/json', ...(c ? { authorization: `Bearer ${c.session.access_token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };

ok('access', 'signed out cannot scan', (await fn(null, { action: 'scan', organiserIds: [oid('Private')] })).status === 401);
ok('access', 'an ordinary account cannot scan', (await fn(dan, { action: 'scan', organiserIds: [oid('Private')] })).status === 403);
ok('access', 'an ordinary account cannot read finds or scans', !(await dan.from('event_finds').select('id')).data?.length && !(await dan.from('event_scans').select('id')).data?.length);
ok('access', 'an ordinary account cannot add or edit organisers', !!(await dan.from('organiser_directory').insert({ name: 'Test X' })).error && !(await dan.from('organiser_directory').update({ name: 'Test Y' }).eq('id', oid('Private')).select()).data?.length);
ok('access', 'signed-out visitors see listed organisers only', (await anon.from('organiser_directory').select('name').like('name', 'Test %')).data?.map((x) => x.name).sort().join() === 'Test Bastion Prod,Test Private,Test Redirect');
let r = await fn(avaC, { action: 'scan', organiserIds: [oid('Private'), oid('Redirect')] });
ok('limits', 'robots.txt is obeyed', r.failures.some((f) => f.name === 'Test Private' && f.reason === 'robots') && !hits.includes('/prive/agenda'));
ok('limits', 'a page cannot redirect the scanner into the internal network', r.failures.some((f) => f.name === 'Test Redirect' && f.reason === 'address_refused'), r.failures);
for (const [label, u] of [['the cloud metadata address', 'http://169.254.169.254/latest'], ['localhost', 'http://localhost:54321/'], ['a decimal IP', 'http://2130706433/'], ['Instagram', 'https://www.instagram.com/x/']]) {
  psql(`update organiser_directory set scan_urls = '{${u}}' where id = '${oid('Redirect')}'`); r = await fn(avaC, { action: 'scan', organiserIds: [oid('Redirect')] });
  ok('limits', `${label} is refused`, ['address_refused', 'social_by_hand'].includes(r.failures[0]?.reason), r.failures[0]?.reason);
}

const [ava, bob] = await Promise.all([person('ava', 8081, true), person('dan', 8082)]); const A = ava.page;
const tab = async (n) => { const el = A.getByRole('tab', { name: n, exact: true }); await el.waitFor(); await sleep(1200); await el.click(); };
const btn = (n) => A.getByRole('button', { name: n }).filter({ visible: true }).first().click();
await bob.go('/events'); await ava.go('/admin/find-events'); await tab('Scan');
await A.getByLabel('Find an organiser').fill('Bastion'); await A.getByRole('checkbox', { name: 'Select Test Bastion Prod' }).click(); await btn(/^Scan 1$/);
ok('scan', 'the dashboard reports what the scan found', await ava.sees('1 scanned: 3 new, 0 changed, 0 already known, 1 with conflicting details.', 30000)); await ava.shot('h01-review');
ok('scan', 'nothing is published by scanning', psql('select count(*) from events') === '0');
ok('review', 'past events are left out', psql(`select count(*) from event_finds where title like 'Vieux%'`) === '0');
ok('review', 'details are read from the page', psql(`select start_time||'-'||end_time||'|'||price||'|'||city||'|'||place||'|'||evidence from event_finds where title like 'Nuit%'`) === '20:30-23:30|1500|Algiers|Bastion 23|structured', psql(`select row_to_json(f) from event_finds f where title like 'Nuit%'`));
ok('review', 'a five-day trip gets its length and destination', psql(`select (end_date-start_date+1)||'|'||destination||'|'||category from event_finds where title like 'Trip%'`) === '5|Djanet|tourism');
await btn(/^Needs a look/); ok('review', 'a date the two pages disagree on is flagged with both dates', await ava.sees(new RegExp(`List says ${day(12)}, its own page says ${day(13)}`))); ok('review', 'a cancelled event is flagged', await ava.sees('Source says cancelled')); await ava.shot('h02-check');
await btn(/^Ready/); await btn(/^Select all 2/); await btn(/^Publish 2$/); await A.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
ok('publish', 'the chosen events are published, after a confirmation', await ava.sees('2 published.', 10000) && psql('select count(*) from events') === '2');
ok('publish', 'another person finds them on Events', await bob.sees('Nuit chaabi au Bastion', 12000) && await bob.sees('Trip to Djanet'));
ok('publish', 'the source and organiser stay attached', psql(`select source_name||'|'||(organiser_id is not null)||'|'||source_url from events where title like 'Nuit%'`) === `Test Bastion Prod|true|${base}/e/chaabi`);
ok('publish', 'publishing the same find twice adds nothing', (await avaC.rpc('publish_finds', { p_items: psql(`select string_agg(id::text, ',') from event_finds where state='published'`).split(',') })).data?.every((x) => x.result === 'already') && psql('select count(*) from events') === '2');
ok('publish', 'a cancelled find cannot be published', (await avaC.rpc('publish_finds', { p_items: [psql(`select id from event_finds where title like 'Soir%'`)], p_reason: 'test' })).data?.[0]?.result === 'cancelled');
ok('publish', 'an ordinary account cannot publish', !!(await dan.rpc('publish_finds', { p_items: [] })).error);
await btn(/^Needs a look/); await A.getByRole('checkbox', { name: 'Select Soirée annulée du port' }).click(); await btn(/^Reject$/); await ava.sees('1 rejected');
r = await fn(avaC, { action: 'scan', organiserIds: [oid('Bastion Prod')] });
ok('again', 'a second scan finds nothing new and duplicates nothing', r.counts.new === 1 && r.counts.duplicate === 2 && psql('select count(*) from event_finds') === '4' && psql('select count(*) from events') === '2', r.counts);
ok('again', 'a rejection stands', psql(`select state from event_finds where title like 'Soir%'`) === 'rejected');
price = '2 000'; r = await fn(avaC, { action: 'scan', organiserIds: [oid('Bastion Prod')] });
ok('change', 'a new price comes back as a change to review, not a new event', r.counts.updated === 1 && psql(`select price from events where title like 'Nuit%'`) === '1500', r.counts);
cancelled = true; await ava.go('/admin/find-events'); await tab('Scan'); await btn(/Recheck published/);
ok('change', 'rechecking notices a cancellation', await ava.sees('1 confirmed, 1 changed.', 30000)); await ava.shot('h03-changed');
await btn(/^Changed/); await btn(/^Select all/); await btn(/^Publish 1$/); await A.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click(); await ava.sees('1 updated.', 10000);
await bob.go('/events'); ok('change', 'visitors then see it as cancelled', await bob.sees('Cancelled', 12000)); await bob.shot('h04-events-phone');
await tab('History'); ok('history', 'every scan is listed', await ava.sees('Rechecked published events')); await ava.shot('h05-history');

await bob.go('/organisers'); ok('directory', 'the directory opens and counts what it lists', await bob.sees(/\d+ organisers/)); await bob.shot('h06-organisers');
await bob.page.getByLabel('Search by name or town').fill('test bastion'); await bob.page.getByText('Test Bastion Prod').click();
ok('directory', 'an organiser shows its coming events', await bob.sees('Trip to Djanet')); await bob.shot('h07-organiser');
await bob.page.getByText('Trip to Djanet').filter({ visible: true }).last().click(); ok('directory', 'and an event leads back to its organiser', await bob.sees('Organised by Test Bastion Prod')); await bob.shot('h08-event');
// agencies: not suggested as places, still found when asked for
psql(`delete from venues where name like 'Zz %'; insert into venues (name, market, category, city, latitude, longitude, is_stub) values ('Zz Agence Test', 'DZ', 'travel', 'Algiers', 36.7601, 3.0502, false), ('Zz Cafe Test', 'DZ', 'cafe', 'Algiers', 36.7602, 3.0503, false)`);
const disc = async (p) => { const { data, error } = await anon.rpc('discover', { p_market: 'DZ', p_limit: 100, p_kinds: ['venue'], ...p }); if (error) throw error; return data.some((x) => /Zz Agence/.test(JSON.stringify(x))) + `/${data.length}`; };
const plain = await disc({}); const asked = await disc({ p_categories: ['travel'] }); const named = await disc({ p_text: 'Zz Agence' });
ok('agencies', 'an agency is not offered among places to go, but its category and its name find it', plain.startsWith('false') && !plain.endsWith('/0') && asked.startsWith('true') && named.startsWith('true'), { plain, asked, named });
psql(`delete from venues where name like 'Zz %'`);
ok('page', 'no script errors, nothing left the machine', consoleErrors.length === 0 && [...outside].every((h) => /openfreemap|openstreetmap|purday|r2\.dev|fonts/.test(h)), { consoleErrors, outside: [...outside] });
// --- the schedule: off until switched on, publishes alone only when allowed, and only what is certain
const due = async (secret = 'local-scheduler-secret', body = { action: 'due' }) => { const r2 = await fetch('http://127.0.0.1:9103/', { method: 'POST', headers: { 'content-type': 'application/json', 'x-scheduler-secret': secret }, body: JSON.stringify(body) }); return { status: r2.status, ...(await r2.json()) }; };
const set = (s) => psql(`update harvest_settings set ${s}`); const num = (q) => Number(psql(q));
psql(`update organiser_directory set next_check_at = now() + interval '9 days'; delete from events; delete from event_finds; delete from event_scans`); cancelled = false;
const only = (n) => psql(`update organiser_directory set page_hash = null, next_check_at = case when name = 'Test ${n}' then null else now() + interval '9 days' end`);
only('Bastion Prod'); set('enabled = false, auto_publish = false');
r = await due(); ok('schedule', 'does nothing while the switch is off', r.off === true && num('select count(*) from event_scans') === 0);
ok('schedule', 'a wrong secret is refused', (await due('guess')).status === 401); ok('schedule', 'the secret opens nothing else', (await due(undefined, { action: 'scan', organiserIds: [oid('Bastion Prod')] })).status === 401); ok('schedule', 'an admin session cannot pose as the schedule', (await fn(avaC, { action: 'due' })).status === 400);
ok('schedule', 'an ordinary account can neither read nor flip the switches', !(await dan.from('harvest_settings').select('enabled')).data?.length && !(await dan.from('harvest_settings').update({ enabled: true }).eq('id', true).select()).data?.length && psql('select enabled from harvest_settings') === 'f');
await ava.go('/admin/find-events'); await tab('Scan'); await A.getByRole('checkbox', { name: 'Check organisers automatically' }).click(); ok('schedule', 'the owner switches it on from the dashboard', await ava.sees('Publish certain finds without review', 10000) && psql('select enabled from harvest_settings') === 't'); await ava.shot('h09-switches');
r = await due(); ok('schedule', 'reads the source whose turn it is, and leaves its finds for a person', r.scanned?.counts.new >= 3 && num(`select count(*) from event_finds where state = 'pending'`) >= 4 && num('select count(*) from events') === 0, r);
ok('schedule', 'and plans its next visit', psql(`select next_check_at between now() + interval '20 hours' and now() + interval '26 hours' and fails = 0 from organiser_directory where name = 'Test Bastion Prod'`) === 't');
r = await due(); ok('schedule', 'nobody due: nobody read', r.scanned === null, r);
only('Private'); await due(); ok('schedule', 'a site that refuses is left alone for a month', psql(`select (fails > 0) || '|' || (next_check_at > now() + interval '29 days') from organiser_directory where name = 'Test Private'`) === 'true|true');
const direct = newClient(); ok('schedule', 'publishing without a person stays shut to everyone else', !!(await direct.rpc('publish_finds', { p_items: [] })).error);
set('auto_publish = true'); only('Bastion Prod'); psql('delete from event_finds'); r = await due();
const live = psql(`select coalesce(string_agg(left(title, 13), ',' order by title), '') from events`);
ok('schedule', 'when allowed, publishes what is certain and nothing else', live.includes('Nuit chaabi') && !/annul|Gala/.test(live) && r.scanned.counts.published === num('select count(*) from events'), { live, r });
ok('schedule', 'the doubtful ones still wait for a person', num(`select count(*) from event_finds where state = 'pending'`) >= 2);
const agenda = pages['/e/chaabi']; pages['/e/chaabi'] = () => '<h1>Nuit chaabi</h1> bientôt';
for (let i = 0; i < 3; i += 1) { psql(`update events set last_verified_at = null where title like 'Nuit%'`); await due(); }
ok('schedule', 'a date gone from its page three times is counted, the event is kept', psql(`select source_misses || '|' || status from events where title like 'Nuit%'`) === '3|scheduled', psql(`select source_misses from events`));
await bob.go('/events'); ok('schedule', 'and visitors are told to check it', await bob.sees('Check the date with the organiser', 12000)); await bob.shot('h10-check-date');
pages['/e/chaabi'] = agenda; psql(`update events set last_verified_at = null where title like 'Nuit%'`); await due(); ok('schedule', 'one good reading clears it', psql(`select source_misses from events where title like 'Nuit%'`) === '0');
set('enabled = false, auto_publish = false');

site.close(); await close(); finish('harvest');
