// A person who has never used Purday: a fresh account with nothing set. They
// find somebody, write to them, and meet the edges: a block, a reset link, a page that needs signing in.
import crypto from 'node:crypto';
import { person, close, consoleErrors, outside } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, accounts, newClient } from './lib.mjs';
const email = `new${Date.now()}@purday.test`, password = crypto.randomBytes(18).toString('base64url');
psql(`delete from auth.users where email like 'new%@purday.test'`);
const made = await newClient().auth.signUp({ email, password, options: { data: { full_name: 'Nour Test' } } }); if (made.error) throw made.error;
accounts.nour = { id: made.data.user.id, email, password }; psql(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id='${id('nour')}'`);
psql(`delete from collaborative_trips; delete from message_requests; update user_settings set profile_visibility='private', allow_requests_from='everyone'; update user_settings set profile_visibility='public' where user_id='${id('ava')}'; delete from follows where '${id('eve')}' in (follower_id, following_id)`);
const see = (p, re, ms = 10000) => p.page.getByText(re).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false);
const tap = (p, re) => p.page.getByRole('button', { name: re }).filter({ visible: true }).first().click();
const path = (p) => new URL(p.page.url()).pathname;
// ---- finding a person and writing to them
const [nour, ava] = await Promise.all([person('nour', 8081), person('ava', 8082, true)]);
await nour.go('/messages'); await tap(nour, 'Outings you can join'); ok('people', 'an empty inbox leads to outings to join', await until(() => path(nour) === '/outings')); await nour.go('/you'); await tap(nour, 'Find people'); await until(() => path(nour) === '/search');
await nour.page.getByRole('textbox').filter({ visible: true }).first().fill('Ava'); ok('people', 'somebody who chose to be found is found by name', await see(nour, 'Ava Test')); await nour.shot('n1-people');
await nour.page.getByRole('link', { name: /Ava Test/ }).filter({ visible: true }).first().click(); await nour.btn('Follow').waitFor(); await sleep(1500); ok('message', 'a stranger\'s profile offers Follow, not Message', await nour.btn('Message').count() === 0); await nour.shot('n1b-stranger');
const walkId = (await ava.client.rpc('create_group_trip', { p_title: 'Harbour walk', p_market: 'DZ', p_start: null, p_end: null, p_public: true })).data.id; await nour.go(`/outings/${walkId}`); await tap(nour, 'Join outing'); await nour.page.getByRole('tab', { name: 'Chat' }).waitFor(); await nour.go(`/u/${id('ava')}`); await tap(nour, 'Message'); ok('message', 'once on the same outing, Message opens the conversation, with only the person in the address', await until(() => path(nour) === `/messages/with/${id('ava')}`) && !nour.page.url().includes('?')); ok('message', 'and it says what they share', await see(nour, 'You were both on Harbour walk')); await nour.shot('n2-dm');
const box = nour.page.getByRole('textbox').filter({ visible: true }).last(); await box.fill('Hi Ava, is the walk open?'); await tap(nour, /^Send message$/); await until(() => psql(`select count(*) from message_requests where sender_id='${id('nour')}'`) === '1'); await sleep(600); await nour.shot('n3-request');
ok('message', 'a stranger\'s first words wait as a request, they do not land in the inbox', psql(`select status from message_requests where sender_id='${id('nour')}'`) === 'pending' && psql(`select count(*) from direct_messages where sender_id='${id('nour')}'`) === '0');
await ava.go('/messages'); await tap(ava, /requests/i); ok('message', 'the other person sees who and what', await see(ava, /is the walk open/)); await ava.shot('n4-requests'); await tap(ava, /^Accept/); await until(() => path(ava).endsWith(id('nour')));
await ava.page.getByRole('textbox').filter({ visible: true }).last().fill('It is, come along'); await tap(ava, /^Send message$/); ok('message', 'accepted, they talk normally', await see(nour, 'It is, come along', 15000)); await nour.shot('n5-talk');
await nour.go(`/messages/with/${id('ava')}`); ok('message', 'the conversation survives a refresh, with the name', await see(nour, 'Ava Test') && await see(nour, 'It is, come along'));

// ---- being found
await nour.go('/you'); ok('found', 'a new person is told they cannot be found yet', await see(nour, /can't find you by name yet/)); await tap(nour, 'Let people find me'); ok('found', 'and one press changes it', await until(() => psql(`select profile_visibility from user_settings where user_id='${id('nour')}'`) === 'public')); await nour.shot('n6-you');

// ---- the edges of joining
const trip = (await ava.client.rpc('create_group_trip', { p_title: 'Edges', p_market: 'DZ', p_start: null, p_end: null, p_public: false })).data.id; await ava.go(`/outings/${trip}`); await tap(ava, /^Invite/); await see(ava, /\/join\/[0-9a-f]{32}/); const read = async () => (await ava.page.getByText(/\/join\/[0-9a-f]{32}/).first().innerText()).match(/\/join\/[0-9a-f]{32}/)[0];
const old = await read(); await ava.shot('n7-invite'); await tap(ava, 'Replace this link'); await see(ava, /Replace the invitation link/); await ava.page.getByRole('button', { name: 'Replace this link' }).filter({ visible: true }).last().click(); const now = await until(async () => { const l = await read().catch(() => old); return l !== old && l; }, 8000);
ok('reset', 'the organiser can replace the link', !!now); await nour.go(old); ok('reset', 'the old one stops working and says so', await see(nour, /doesn't work/)); await nour.shot('n8-oldlink'); await nour.go(now || old); ok('reset', 'the new one works', await nour.btn('Join outing').waitFor({ timeout: 10000 }).then(() => true, () => false));
const fay = await person('fay', 8081); await fay.go(now || old); await sleep(2500); await fay.shot('n9-blocked'); ok('blocked', 'somebody with a block between them and the organiser is not shown the outing or its people', await fay.btn('Join outing').count() === 0 && !(await fay.page.locator('body').innerText()).includes('Ava Test'));
psql(`update collaborative_trips set is_public=true where id='${trip}'`); await fay.go(`/outings/${trip}`); await sleep(2000); ok('blocked', 'not even when it is open to everyone', await fay.btn('Join outing').count() === 0 && !(await fay.page.locator('body').innerText()).includes('Ava Test')); await fay.go('/outings'); await sleep(2000); ok('blocked', 'nor offered it on Outings', await fay.page.getByText('Edges', { exact: true }).count() === 0);

// ---- a private page from a link while signed out
const eve = await person('eve', 8082, false, { signedOut: true }); await eve.go(`/messages/with/${id('ava')}`); ok('return', 'signed out, a conversation asks for sign-in', await see(eve, /[Ss]ign in/)); await eve.shot('n10-signedout'); await tap(eve, 'Sign in'); await eve.page.waitForURL(/sign-in/); await tap(eve, /Google/); ok('return', 'and signing in comes back to it', await until(() => path(eve) === `/messages/with/${id('ava')}`, 20000), path(eve));
await eve.ctx.clearCookies(); const guest = await person('eve', 8082, true, { signedOut: true }); await guest.go(`/u/${id('ava')}`); ok('guest', 'a profile link opens for anyone', await see(guest, 'Ava Test')); await tap(guest, 'Follow'); ok('guest', 'and asks for sign-in only when they act', await until(() => path(guest) === '/sign-in'));
ok('app', 'no page errors, nothing left the machine', consoleErrors.length === 0 && [...outside].every((h) => !/supabase|purday/.test(h)), { consoleErrors: consoleErrors.slice(0, 5), outside: [...outside] });
psql(`delete from auth.users where id='${id('nour')}'; update user_settings set profile_visibility='private'; delete from collaborative_trips; delete from message_requests`);
await close(); finish('A NEW PERSON');
