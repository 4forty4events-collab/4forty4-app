// The setting as shipped, in real browsers: outings get a sound call, nothing else shows a call button.
import { person, close, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, until, sleep } from './lib.mjs';
psql(`delete from calls; delete from call_token_requests; delete from collaborative_trips where title = 'Essai portée'; delete from group_chats; delete from user_blocks where blocker_id in ('${id('ava')}','${id('ben')}','${id('dan')}'); update user_settings set allow_calls = true; update call_settings set enabled = true, allowed_kinds = default, video_allowed = default`);
const trip = psql(`insert into collaborative_trips (title, created_by) values ('Essai portée', '${id('ava')}') returning id`).split('\n')[0]; psql(`insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ava')}', 'owner'), ('${trip}', '${id('ben')}', 'viewer') on conflict do nothing`);
const [ava, ben] = await Promise.all([person('ava', 8081, true), person('ben', 8082)]); await ava.client.rpc('create_group', { p_name: 'Portée', p_members: [id('ben')] });
for (const p of [ava, ben]) await p.page.addInitScript(() => { const R = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.__pcs.push(this); } }; });
const energy = (p) => p.page.evaluate(async () => { let e = 0; for (const pc of window.__pcs) if (pc.connectionState !== 'closed') (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') e += s.totalAudioEnergy ?? 0; }); return e; });
await Promise.all([ava.go(`/outings/${trip}`), ben.go('/')]); await ava.btn('Audio call').waitFor({ timeout: 15000 });
ok('scope', 'an outing offers a sound call and no video', await ava.btn('Video call').count() === 0); await ava.shot('s01-outing'); await sleep(2500);
await ava.btn('Audio call').click(); const ring = ben.page.getByRole('alertdialog'); await ring.waitFor({ timeout: 12000 }); await ring.getByRole('button', { name: 'Accept', exact: true }).click();
ok('scope', 'it connects, with sound both ways', await until(async () => await energy(ava) > 0.001 && await energy(ben) > 0.001, 20000));
const room = (p) => p.page.getByRole('dialog', { name: /Call with/ }); ok('scope', 'no camera button in the call', await room(ava).getByRole('button', { name: /camera/i }).count() === 0 && await room(ben).getByRole('button', { name: /camera/i }).count() === 0); await ben.shot('s02-call');
await room(ava).getByRole('button', { name: 'Hang up' }).click(); await room(ben).getByRole('button', { name: 'Hang up' }).click().catch(() => {}); await sleep(1500);
await ava.openGroup('Portée'); await sleep(3000); ok('scope', 'a group chat shows no call buttons', await ava.btn('Audio call').count() === 0 && await ava.btn('Video call').count() === 0);
await ava.go('/messages'); await ava.page.getByRole('button', { name: /Dan Test/ }).first().click(); await ava.page.getByRole('textbox', { name: /Message/ }).waitFor(); await sleep(3000); ok('scope', 'nor does a 1:1 chat', await ava.btn('Audio call').count() === 0 && await ava.btn('Video call').count() === 0);
ok('page', 'no script errors', consoleErrors.length === 0, consoleErrors); psql(`update call_settings set enabled = false; delete from collaborative_trips where id = '${trip}'; delete from group_chats`); await close(); finish('calls scope');
