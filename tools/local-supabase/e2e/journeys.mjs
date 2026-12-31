// The journeys people actually make, across features, in real browsers on the local stack.
import { person, close, consoleErrors, outside } from './ui.mjs';
import { seedCatalogue } from './catalogue.mjs';
import { id, ok, finish, psql, until, sleep } from './lib.mjs';
seedCatalogue(); const day = (n) => new Date(Date.now() + 3600e3 + n * 864e5).toISOString().slice(0, 10); const at = (h) => new Date(Date.now() + h * 3600e3).toISOString();
psql(`update profiles set is_admin = (id = '${id('ava')}'); delete from event_finds; delete from events; delete from premium_drops; delete from organizers; delete from collaborative_trips where title like 'Essai %'; delete from saved_items;
delete from organiser_directory where name = 'Essai Dunes Voyages'; insert into organiser_directory (name, kind, city, phone, status) values ('Essai Dunes Voyages', 'agency', 'Algiers', '0550 00 00 00', 'listed');
insert into events (title, market, category, start_time, end_time, start_time_known, duration_days, city, destination, venue_id, organiser_id, source_name, source_url, price, currency) values
 ('Essai Festival des oasis', 'DZ', 'festival', '${at(-30)}', '${at(30)}', true, 1, 'Algiers', null, (select id from venues where name like 'Essai Galerie%' limit 1), null, 'Essai', 'https://example.dz/1', 0, 'DZD'),
 ('Essai Dunes de Taghit', 'DZ', 'tourism', '${day(5)} 00:00+01', null, false, 4, null, 'Taghit', null, (select id from organiser_directory where name = 'Essai Dunes Voyages'), 'Essai Dunes Voyages', 'https://example.dz/2', 32000, 'DZD'),
 ('Essai Soirée raï', 'DZ', 'nightlife', '${at(6)}', '${at(10)}', true, 1, 'Algiers', null, null, null, 'Essai', 'https://example.dz/3', 2500, 'DZD')
 ${Array.from({ length: 24 }, (_, i) => `,('Essai Atelier ${i + 1}', 'DZ', 'culture', '${day(8 + i)} 18:00+01', null, true, 1, 'Algiers', null, null, null, 'Essai', 'https://example.dz/a${i}', 500, 'DZD')`).join('')};
insert into follows (follower_id, following_id) values ('${id('ben')}', '${id('dan')}'), ('${id('dan')}', '${id('ben')}') on conflict do nothing`);
const [ava, dan, ben] = await Promise.all([person('ava', 8081, true), person('dan', 8082), person('ben', 8082)]); const D = dan.page; const tap = (p, s) => p.text(s).first().click(); const chip = (p, n) => p.page.getByRole('button', { name: n, exact: true }).filter({ visible: true }).first().click();

// festival on now -> save -> outing
await dan.go('/events'); ok('festival', 'what is running is marked as running, what is ahead is not', await dan.sees(/On now/) && await dan.sees('In 5 days'));
await tap(dan, 'Essai Festival des oasis'); await D.getByRole('button', { name: /^Save/ }).first().click();
ok('festival', 'saving it from its page', await until(() => psql(`select count(*) from saved_items where user_id = '${id('dan')}'`) !== '0', 8000)); await dan.shot('j01-event');
await chip(dan, 'Add to outing'); await chip(dan, 'New outing with this'); await D.waitForURL(/outings\//, { timeout: 15000 }).catch(() => {});
ok('festival', 'one tap makes an outing with it, on its dates', psql(`select t.start_date||'|'||t.end_date||'|'||(select count(*) from trip_items i where i.trip_id = t.id and i.event_id is not null) from collaborative_trips t where title = 'Essai Festival des oasis'`) === `${at(-30 + 1).slice(0, 10)}|${at(30 + 1).slice(0, 10)}|1`, psql(`select start_date, end_date from collaborative_trips where title like 'Essai F%'`)); await sleep(1500); await dan.shot('j02-outing');
await dan.go('/saved'); ok('festival', 'and it is in Saved', await dan.sees('Essai Festival des oasis'));

// agency -> its trip -> outing with friends -> chat
await dan.go('/organisers'); await D.getByLabel('Search by name or town').fill('dunes'); await tap(dan, 'Essai Dunes Voyages'); ok('agency', 'an agency shows its dated trip', await dan.sees('Essai Dunes de Taghit')); await tap(dan, 'Essai Dunes de Taghit');
await chip(dan, 'Add to outing'); await chip(dan, 'New outing with this'); await D.waitForURL(/outings\//, { timeout: 15000 }); await sleep(1500); const trip = psql(`select id from collaborative_trips where title = 'Essai Dunes de Taghit'`);
ok('agency', 'a four-day trip makes a four-day outing', psql(`select end_date - start_date + 1 from collaborative_trips where id = '${trip}'`) === '4');
ok('friends', 'a new outing offers the invitation straight away', await dan.sees(/Your outing is ready/)); await chip(dan, 'Done'); await D.getByRole('button', { name: /people|Together|going/i }).first().click(); await D.getByRole('button', { name: 'Add Ben Test' }).click(); ok('friends', 'a friend is added from the outing', await until(() => psql(`select count(*) from trip_participants where trip_id = '${trip}' and user_id = '${id('ben')}'`) === '1', 8000)); await dan.shot('j03-people');
await ben.go('/outings'); ok('friends', 'the friend sees it among their outings', await ben.sees('Essai Dunes de Taghit')); await sleep(1500); await tap(ben, 'Essai Dunes de Taghit'); await ben.page.getByRole('tab', { name: /Chat/ }).click(); await ben.page.getByRole('textbox').last().waitFor();
await dan.go(`/outings/${trip}`); await D.getByRole('tab', { name: /Chat/ }).click(); const box = D.getByRole('textbox').last(); await box.fill('On part à 23h ?'); await D.getByRole('button', { name: /Send/ }).last().click();
ok('friends', 'a message in the outing chat reaches them live', await ben.sees('On part à 23h ?', 10000)); await ben.shot('j04-chat');

// an organiser publishes, others find it
await ava.go('/'); psql(`insert into organizers (owner_id, name, market) values ('${id('ava')}', 'Essai Prod', 'DZ')`); const A = ava.page; await ava.go('/you'); await A.getByText('Manage your business').click(); await A.getByText(/New event/i).filter({ visible: true }).first().click();
await A.getByLabel('Event title').fill('Essai Nuit gnawa'); await A.getByLabel('Starts (YYYY-MM-DD)').fill(day(1)); await A.getByLabel('Start time (HH:MM, optional)').fill('21:00'); await A.getByLabel('End time (optional)').fill('01:00'); await A.getByLabel('Price (DZD)').fill('1800'); await ava.shot('j05-composer');
await dan.go('/events'); await A.getByRole('button', { name: /^Create/ }).filter({ visible: true }).last().click();
ok('publish', 'an organiser publishes from their page', await until(() => psql(`select count(*) from events where title = 'Essai Nuit gnawa'`) === '1', 10000), psql(`select start_time, end_time, city from events where title = 'Essai Nuit gnawa'`));
ok('publish', 'it appears on an Events page already open', await dan.sees('Essai Nuit gnawa', 12000));
await dan.go('/search'); await D.getByRole('textbox').first().fill('gnawa'); ok('publish', 'and in search', await dan.sees('Essai Nuit gnawa', 10000)); await dan.go('/'); ok('publish', 'and on Discover', await dan.sees('Essai Nuit gnawa', 10000));

// find: today, a party, a trip
await dan.go('/events'); await chip(dan, 'Today'); ok('find', 'something today', await dan.sees('Essai Festival des oasis')); await chip(dan, 'Music & nightlife'); ok('find', 'a party', await dan.sees('Essai Soirée raï') && await dan.gone('Essai Atelier 1')); await chip(dan, 'Trips'); ok('find', 'a trip to join, and no exhibition among them', await dan.sees('Essai Dunes de Taghit') && await dan.gone('Essai Festival des oasis')); await dan.shot('j06-trips');
await dan.go('/search'); await D.getByRole('textbox').first().fill('Taghit'); await dan.sees('Essai Dunes de Taghit', 10000); await sleep(1200); const seen = (await D.locator('body').innerText()); const grounds = new Set(seen.match(/Essai Terrain de Taghit \d+/g) ?? []).size;
ok('find', 'a destination search shows the trip, not a wall of football grounds', seen.includes('Essai Dunes de Taghit') && grounds <= 2, { grounds }); await dan.shot('j07-taghit');

// back keeps your place
const top = () => D.evaluate(() => Math.max(...[...document.querySelectorAll('div')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().height > 300 && !e.closest('[aria-hidden=true]')).map((e) => e.scrollTop)));
for (const [name, url, find] of [['Events', '/events', /Essai Atelier \d/], ['Organisers', '/organisers', /Voyage|Travel/], ['Discover', '/', /Essai|Grottes Merveilleuses|Royal Mausoleum of El|Fort of Santa Cruz/]]) {
  await dan.go(url); await sleep(2500); await D.mouse.move(195, 500); for (let i = 0; i < 6; i += 1) { await D.mouse.wheel(0, 250); await sleep(120); } await sleep(900); const before = await top();
  const el = D.getByText(find).filter({ visible: true }); let done = false; for (let i = 0; i < await el.count() && !done; i += 1) { const b = await el.nth(i).boundingBox(); if (b && b.y > 80 && b.y < 720 && b.x >= 0 && b.x < 300) { await D.mouse.click(b.x + 5, b.y + 5); done = true; } }
  await sleep(1800); const moved = new URL(D.url()).pathname !== url; await D.goBack(); await sleep(1500); const after = await top(); ok('back', `${name}: Back returns to the same place in the list`, done && moved && before > 300 && Math.abs(before - after) < 60, { before, after, moved });
}
await dan.go('/safety'); await D.getByRole('button', { name: 'Back' }).first().click(); ok('back', 'opened from a link, Back still leads somewhere', await dan.sees('Discover') && new URL(D.url()).pathname === '/');

// Exclusives
const { error } = await ava.client.rpc('create_drop', { p_market: 'DZ', p_title: 'Essai table du chef', p_teaser: 'Une table', p_venue_name: 'Essai', p_category: 'restaurant', p_cover_image_url: null, p_drop_at: at(-0.1), p_ends_at: at(48), p_allocation: 2 });
ok('exclusive', 'an admin opens an exclusive', !error, error?.message); await dan.go('/events'); await chip(dan, 'Exclusives'); ok('exclusive', 'it has its own place on Events', await dan.sees('Essai table du chef', 10000)); await dan.shot('j08-exclusive');
await D.getByRole('button', { name: /claim/i }).first().click(); ok('exclusive', 'a claim takes one real place', await until(() => psql(`select claimed_count from premium_drops where title = 'Essai table du chef'`) === '1', 8000)); await dan.client.rpc('claim_drop', { p_drop_id: psql(`select id from premium_drops limit 1`) }); ok('exclusive', 'claiming twice takes no second one', psql(`select claimed_count from premium_drops where title = 'Essai table du chef'`) === '1');

// first visit in the reader's own language
for (const [loc, words, dir] of [['fr-FR', 'Événements', 'ltr'], ['ar-DZ', 'فعاليات', 'rtl']]) { const p = await person('ben', 8082, false, { locale: loc }); await p.ctx.addInitScript(() => localStorage.removeItem('sb-127-auth-token')); await p.go('/events'); await sleep(2500); const t = await p.page.locator('body').innerText(); ok('language', `${loc}: a first visit reads in that language`, t.includes(words) || new RegExp(words.slice(2)).test(t), t.slice(0, 80)); ok('language', `${loc}: direction ${dir}`, await p.page.evaluate(() => document.documentElement.dir) === dir); await p.shot(`j09-${loc}`); await p.ctx.close(); }
ok('page', 'no script errors, nothing left the machine', consoleErrors.length === 0 && [...outside].every((h) => /openfreemap|openstreetmap|carto|r2\.dev|fonts/.test(h)), { consoleErrors, outside: [...outside] });
await close(); finish('journeys');
