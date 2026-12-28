// The joining journey in real browsers: an organiser on a desktop, a brand-new person on a phone who
// starts signed out, and a third who only finds the outing. Nobody follows anybody.
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs'; import path from 'node:path';
import { person, close, consoleErrors, outside } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, accounts, root } from './lib.mjs';
psql(`delete from collaborative_trips; delete from trip_join_log; delete from notifications; delete from calls; delete from follows where '${id('eve')}' in (follower_id, following_id) or follower_id='${id('cleo')}'; update call_settings set enabled=true, allowed_kinds='{outing}', video_allowed=false; update user_settings set allow_calls=true`);
const energy = (p) => p.page.evaluate(async () => { let e = 0; for (const pc of window.__pcs ?? []) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') e += s.totalAudioEnergy ?? 0; }); } return e; });
const instrument = (p) => p.page.addInitScript(() => { const R = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.__pcs.push(this); } }; });
const [ava, eve, cleo] = await Promise.all([person('ava', 8081, true), person('eve', 8082, false, { signedOut: true }), person('cleo', 8082)]); await Promise.all([ava, eve, cleo].map(instrument));
const see = (p, re, ms = 10000) => p.page.getByText(re).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false);
const tap = (p, re) => p.page.getByRole('button', { name: re }).filter({ visible: true }).first().click();
const chat = async (p, text) => { const tab = p.page.getByRole('tab', { name: 'Chat' }); if (await tab.count()) await tab.click(); if (text) { await p.page.getByPlaceholder(/Message|Ask/).filter({ visible: true }).last().fill(text); await tap(p, /^Send(?! a )/); } };
const url = (p) => new URL(p.page.url());

// ---- create, and the invitation is the next thing you see
await ava.go('/outings'); await tap(ava, /New outing/); await ava.page.getByLabel('Outing title').fill('Casbah on foot'); await ava.shot('q01-create'); await tap(ava, /^Create outing/);
ok('create', 'who is coming is asked straight after creating', await see(ava, /Your outing is ready/)); await see(ava, /\/join\/[0-9a-f]{32}/); await ava.shot('q02-invite');
const link = (await ava.page.getByText(/\/join\/[0-9a-f]{32}/).first().innerText()).match(/\/join\/[0-9a-f]{32}/)[0]; const trip = url(ava).pathname.split('/')[2];
ok('create', 'the address holds only the outing', url(ava).search === '', url(ava).search); await tap(ava, /^Done/); await chat(ava, 'first plans');

// ---- a new person, signed out, on a phone
await eve.go(link); ok('invite', 'signed out, the invitation says who and what, with one clear way in', await see(eve, /Ava Test invited you/) && await see(eve, 'Casbah on foot') && await eve.btn('Sign in and join').count() === 1); await eve.shot('q03-invited');
ok('invite', 'the plan and chat stay private until they join', !(await eve.page.locator('body').innerText()).includes('first plans'));
await tap(eve, 'Sign in and join'); await eve.page.waitForURL(/sign-in/); await eve.shot('q04-signin'); await tap(eve, /Google/);
ok('return', 'after Google they are in the outing itself, not on the homepage', await until(async () => url(eve).pathname === `/outings/${trip}`, 20000), url(eve).pathname); await sleep(1500); await eve.shot('q05-joined');
ok('return', 'joined, without pressing Join again', psql(`select role from trip_participants where trip_id='${trip}' and user_id='${id('eve')}'`) === 'viewer');
await chat(eve); ok('chat', 'they see the outing conversation', await see(eve, 'first plans')); await chat(eve, 'hello, I am in'); ok('chat', 'and the organiser hears from them live', await see(ava, 'hello, I am in')); await eve.shot('q06-chat');
await chat(ava, 'welcome'); ok('chat', 'and they hear back', await see(eve, 'welcome'));
await tap(ava, /People on this outing/); ok('people', 'the organiser sees them at once, as going', await see(ava, 'Eve Test') && await see(ava, /^Going$/)); await ava.shot('q07-people');
await ava.page.getByRole('link', { name: /Eve Test's profile/ }).last().click(); ok('people', 'a name in the list opens the profile', await until(() => url(ava).pathname === `/u/${id('eve')}`, 6000)); await ava.shot('q08-profile');
await ava.btn('Follow').click(); ok('follow', 'and can be followed, no conditions', await see(ava, 'Following') && await until(() => psql(`select count(*) from follows where follower_id='${id('ava')}' and following_id='${id('eve')}'`) === '1'));

// ---- a call, real sound
await ava.go(`/outings/${trip}`); await eve.btn('Audio call').waitFor({ timeout: 25000 }); await tap(eve, 'Audio call');
ok('call', 'the person who joined starts an audio call and the organiser is asked', await ava.page.getByRole('button', { name: 'Accept' }).filter({ visible: true }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)); await ava.shot('q09-call');
await ava.page.getByRole('button', { name: 'Accept' }).filter({ visible: true }).first().click(); ok('call', 'each hears the other', await until(async () => await energy(ava) > 0.001 && await energy(eve) > 0.001, 25000), { ava: await energy(ava), eve: await energy(eve) }); await eve.shot('q10-call-phone');
ok('call', 'no video anywhere', await eve.page.getByRole('button', { name: /camera|video/i }).count() === 0);
ok('call', 'someone not on it is told nothing', (await cleo.client.from('calls').select('id')).data.length === 0);
// removal in mid-call
let t0 = Date.now(); await ava.client.from('trip_participants').delete().eq('trip_id', trip).eq('user_id', id('eve'));
ok('removed', 'taken off the outing, the call stops for them', await until(async () => await eve.page.getByRole('dialog', { name: /Call with/ }).count() === 0, 25000), `${Date.now() - t0} ms`);
ok('removed', 'and the outing closes in front of them', await see(eve, /isn't available/, 25000), `${Date.now() - t0} ms`); await eve.shot('q11-removed');
await eve.go(link); ok('removed', 'the old link does not let them back in', await see(eve, /doesn't work/)); await tap(ava, /Hang up/).catch(() => {});

// ---- public: found, opened, joined
await tap(ava, /^Got it|^Close/).catch(() => {}); await ava.page.getByRole('switch', { name: /Open to everyone/ }).click(); ok('public', 'opening it to everyone is explained first', await see(ava, /Open this outing to everyone/)); await ava.shot('q12-open'); await tap(ava, 'Open it'); await until(() => psql(`select is_public from collaborative_trips where id='${trip}'`) === 't');
await cleo.go('/outings'); ok('public', 'it is on the Outings page for someone who knows nobody', await see(cleo, 'Casbah on foot')); await cleo.shot('q13-find'); await tap(cleo, /Casbah on foot/);
ok('public', 'it opens on a page with a clear Join', await see(cleo, /Organised by Ava Test/) && await cleo.btn('Join outing').count() === 1 && !(await cleo.page.locator('body').innerText()).includes('hello, I am in')); await cleo.shot('q14-public');
await tap(cleo, 'Join outing'); ok('public', 'Join is all it takes', await cleo.page.getByRole('tab', { name: 'Chat' }).waitFor({ timeout: 10000 }).then(() => true, () => false)); await cleo.shot('q15-in'); await chat(cleo, 'cleo here'); ok('public', 'and they can talk straight away', await see(ava, 'cleo here'));
await tap(cleo, /People on this outing/); const f = cleo.page.getByRole('button', { name: 'Follow', exact: true }).filter({ visible: true }); ok('public', 'and follow the organiser from there', await f.count() >= 1); await f.first().click(); await until(() => psql(`select count(*) from follows where follower_id='${id('cleo')}' and following_id='${id('ava')}'`) === '1'); await cleo.shot('q16-people');
await cleo.page.keyboard.press('Escape'); ok('notify', 'the organiser is told who joined', psql(`select count(*) from notifications where user_id='${id('ava')}' and type='trip_joined'`) !== '0'); await ava.go('/notifications'); await see(ava, /joined your outing/); await ava.shot('q17-notifications');

// ---- links that should not work, and a lost connection
psql(`update trip_invites set expires_at = now() - interval '1 minute' where trip_id='${trip}'`); await cleo.client.rpc('noop').then(() => {}, () => {}); const guest = eve; psql(`delete from trip_removed`); await guest.go(link); ok('links', 'an expired invitation says so', await see(guest, /has expired/)); await guest.shot('q18-expired');
psql(`update collaborative_trips set status='completed' where id='${trip}'`); await guest.go(`/outings/${trip}`); ok('links', 'a finished outing says so and offers no Join', await see(guest, /has finished/) && await guest.btn('Join outing').count() === 0); await guest.shot('q19-over');
psql(`update collaborative_trips set status='active' where id='${trip}'`); await guest.go(`/outings/${trip}`); await guest.btn('Join outing').waitFor(); await guest.ctx.setOffline(true); await tap(guest, 'Join outing'); ok('network', 'joining without a connection says why', await see(guest, /Couldn't reach Purday/, 20000)); await guest.shot('q20-offline');
await guest.ctx.setOffline(false); await sleep(800); await tap(guest, 'Join outing'); ok('network', 'and works when it is back', await guest.page.getByRole('tab', { name: 'Chat' }).waitFor({ timeout: 10000 }).then(() => true, () => false));
ok('app', 'no page errors, nothing left the machine', consoleErrors.length === 0 && [...outside].every((h) => !/supabase|purday/.test(h)), { consoleErrors: consoleErrors.slice(0, 5), outside: [...outside] });
psql(`delete from follows where '${id('eve')}' in (follower_id, following_id)`); // later suites need Eve to know nobody
await close(); finish('JOINING IN THE BROWSER');
