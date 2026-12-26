// Calls between real browsers through a real LiveKit server, with real tokens. The only
// stand-in is Chrome's fake microphone and camera. Needs services.mjs, livekit.sh, MEDIA=1.
import { person, close, consoleErrors, outside } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, signIn } from './lib.mjs';

const reset = () => psql(`delete from calls; delete from notifications where type='call_missed'; delete from user_blocks where blocker_id in ('${id('ava')}','${id('dan')}')`);
reset(); psql(`delete from group_chats; update call_settings set enabled=false, user_daily_minutes=120; update user_settings set allow_calls=true`);
const fn = async (who, body) => { const r = await fetch('http://127.0.0.1:9102', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${who.session.access_token}` }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const latest = (cols = 'status') => psql(`select ${cols} from calls order by started_at desc limit 1`);
// What is really arriving: decoded frames and audio energy, from the browser's own statistics.
const instrument = (p) => p.page.addInitScript(() => { const R = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.__pcs.push(this); } }; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__tracks = []; navigator.mediaDevices.getUserMedia = async (c) => { const s = await g(c); window.__tracks.push(...s.getTracks()); return s; }; });
const inbound = (p) => p.page.evaluate(async () => { const o = { frames: 0, energy: 0, audioPackets: 0 }; for (const pc of window.__pcs) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach((s) => { if (s.type !== 'inbound-rtp') return; if (s.kind === 'video') o.frames += s.framesDecoded ?? 0; else { o.energy += s.totalAudioEnergy ?? 0; o.audioPackets += s.packetsReceived; } }); } return o; });
// When a picture is missing: did the camera start, was it sent, did anything arrive?
const why = async (p) => p.page.evaluate(async () => { const o = { tracks: window.__tracks.map((t) => `${t.kind}:${t.readyState}:${t.enabled}`), out: [], in: [], tiles: [...document.querySelectorAll('video[data-call-video]')].map((v) => `${v.clientWidth}x${v.clientHeight} rs${v.readyState}`), vis: document.visibilityState, text: document.querySelector('[role=dialog]')?.innerText.slice(0, 160) }; for (const pc of window.__pcs) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach((x) => { if (x.kind !== 'video') return; if (x.type === 'outbound-rtp') o.out.push(`${x.rid ?? ''} active=${x.active} sent=${x.framesSent} ${x.qualityLimitationReason}`); if (x.type === 'inbound-rtp') o.in.push(`recv=${x.framesReceived} dec=${x.framesDecoded}`); }); } return o; });
const micsOn = (p) => p.page.evaluate(() => window.__tracks.filter((t) => t.readyState === 'live').length);
const openDm = async (p, n) => { await p.go('/messages'); await p.page.getByRole('button', { name: new RegExp(n) }).first().click(); await p.page.getByRole('textbox', { name: /Message/ }).waitFor(); };
const card = (p) => p.page.getByRole('alertdialog'); const incoming = (p, ms = 12000) => card(p).waitFor({ timeout: ms }).then(() => true, () => false);
const inCard = (p, name) => card(p).getByRole('button', { name, exact: true });
const room = (p) => p.page.getByRole('dialog', { name: /Call with/ });
const gone = (p) => until(async () => await room(p).count() === 0, 12000);

const [ava, dan, ben] = await Promise.all([person('ava', 8081, true), person('dan', 8082), person('ben', 8082)]);
await Promise.all([ava, dan, ben].map(instrument));
await openDm(ava, 'Dan Test'); await sleep(1500);
ok('switch', 'switched off: no call buttons, and the server refuses', await ava.btn('Audio call').count() === 0 && (await ava.client.rpc('start_call', { p_kind: 'direct', p_target: id('dan'), p_video: false })).error?.message === 'CALLS_OFF');
psql(`update call_settings set enabled=true, allowed_kinds='{direct,group,outing}', video_allowed=true`);
await Promise.all([openDm(ava, 'Dan Test'), dan.go('/outings'), ben.go('/')]); await ava.btn('Audio call').waitFor({ timeout: 15000 }); await sleep(3000);

// audio, accept, mute, hang up
let t0 = Date.now(); await ava.btn('Audio call').click(); ok('ring', 'the other person sees it, on whatever page they are', await incoming(dan), `${Date.now() - t0} ms after pressing call`);
await dan.shot('c01-incoming'); ok('ring', 'the caller sees it ringing', await room(ava).getByText('Ringing').waitFor({ timeout: 8000 }).then(() => true, () => false)); await ava.shot('c02-ringing');
t0 = Date.now(); await inCard(dan, 'Accept').click(); const heard = await until(async () => (await inbound(ava)).energy > 0.001 && (await inbound(dan)).energy > 0.001, 20000);
ok('audio', 'sound reaches both sides', heard, { ms: Date.now() - t0, ava: await inbound(ava), dan: await inbound(dan) });
await sleep(2500); ok('audio', 'a running timer on both', /0:0\d/.test(await room(ava).innerText()) && /0:0\d/.test(await room(dan).innerText())); await dan.shot('c03-audio');
await room(ava).getByRole('button', { name: 'Mute microphone' }).click(); await sleep(1200); const e1 = (await inbound(dan)).energy; await sleep(2500); const e2 = (await inbound(dan)).energy;
ok('audio', 'mute stops the sound, and the other side sees it', e2 - e1 < 1e-4 && await room(dan).getByRole('img', { name: 'Muted' }).count() === 1, { e1, e2 });
await room(ava).getByRole('button', { name: 'Unmute microphone' }).click();
await room(dan).getByRole('button', { name: 'Make the call small' }).click(); await dan.page.getByRole('button', { name: 'Open the call' }).waitFor(); await dan.text('Discover').first().click(); await sleep(1500);
const m1 = (await inbound(dan)).audioPackets; await sleep(1000); ok('audio', 'made small, it carries on while browsing', (await inbound(dan)).audioPackets > m1); await dan.shot('c04-small');
await dan.page.getByRole('button', { name: 'Hang up' }).click(); ok('end', 'hanging up ends it for both and releases every microphone', await gone(ava) && latest('status||end_reason') === 'endedhung_up' && await micsOn(ava) === 0 && await micsOn(dan) === 0, latest('status, end_reason, answered_at is not null'));

// video: both cameras, camera off/on, switch, sound settings
await ava.btn('Video call').click(); await incoming(dan); await inCard(dan, 'Accept').click();
ok('video', 'pictures reach both sides', await until(async () => (await inbound(ava)).frames > 20 && (await inbound(dan)).frames > 20, 25000), { ava: (await inbound(ava)).frames, dan: (await inbound(dan)).frames });
await sleep(1000); await ava.shot('c05-video-desktop'); await dan.shot('c06-video-phone');
const vids = () => dan.page.locator('video[data-call-video]').count(); const v2 = await vids(); await room(ava).getByRole('button', { name: 'Turn camera off' }).click(); ok('video', 'turning the camera off removes the picture for the other side', await until(async () => await vids() === v2 - 1, 8000));
await room(ava).getByRole('button', { name: 'Turn camera on' }).click(); ok('video', 'and back on', await until(async () => await vids() === v2, 8000));
await room(ava).getByRole('button', { name: 'Sound settings' }).click(); await sleep(400); ok('devices', 'speakers and microphones can be chosen', await ava.page.getByRole('radio').count() >= 2, `${await ava.page.getByRole('radio').count()} choices`);
await ava.page.getByRole('radio').last().click(); await sleep(800); ok('devices', 'choosing one keeps the call going', await room(ava).count() === 1);
// a dropped connection
await dan.ctx.setOffline(true); ok('network', 'losing the network says reconnecting', await until(async () => /Reconnecting/.test(await room(dan).innerText()), 3000)); await dan.shot('c07-reconnecting'); await sleep(20000);
await dan.ctx.setOffline(false); const back = await until(async () => /\d:\d\d/.test(await room(dan).innerText().catch(() => '')) && !/Reconnecting/.test(await room(dan).innerText()), 3000); const f0 = (await inbound(dan)).frames; const moved = await until(async () => (await inbound(dan)).frames > f0 + 20, 20000);
ok('network', 'and it recovers by itself, with pictures', back && moved, { before: f0, after: (await inbound(dan)).frames });
await room(ava).getByRole('button', { name: 'Hang up' }).click(); await gone(dan);

// not answered in every way
await ava.btn('Audio call').click(); await incoming(dan); await inCard(dan, 'Decline').click(); ok('decline', 'declining tells the caller', await ava.sees('Call declined', 8000) && await gone(ava) && latest('end_reason') === 'declined');
await sleep(500); await ava.btn('Audio call').click(); await incoming(dan); await room(ava).getByRole('button', { name: 'Cancel call' }).click();
ok('cancel', 'cancelling stops the ringing and leaves a missed call', await until(async () => await card(dan).count() === 0, 8000) && psql(`select count(*) from notifications where type='call_missed' and user_id='${id('dan')}'`) === '1');
await ava.btn('Audio call').click(); await incoming(dan); ok('unanswered', 'it rings for 45 seconds, then stops for both', await until(async () => latest() === 'ended', 50000) && latest('end_reason') === 'unanswered' && await gone(ava) && await card(dan).count() === 0, latest("round(extract(epoch from ended_at - started_at)) || ' s'"));
await sleep(500); await ava.btn('Audio call').click(); await sleep(1500); ok('limit', 'ringing the same person again and again is refused', await ava.sees("You've called a lot in a short time. Wait a few minutes.", 6000) && await micsOn(ava) === 0);
await dan.go('/calls'); await dan.sees('Missed', 5000); await dan.shot('c08-history'); ok('history', 'calls are listed with what happened', await dan.page.getByText(/Missed ·/).count() >= 2 && await dan.page.getByText(/Incoming · 0:/).count() === 2);
await dan.go('/notifications'); ok('history', 'and a missed call is a notification', await dan.sees('Missed call from Ava Test', 6000)); reset();

// both press call at the same moment
await Promise.all([openDm(ava, 'Dan Test'), openDm(dan, 'Ava Test')]); await Promise.all([ava.btn('Audio call').waitFor(), dan.btn('Audio call').waitFor()]); await sleep(1500);
await Promise.all([ava.btn('Audio call').click(), dan.btn('Audio call').click()]);
ok('together', 'calling each other at once makes one call that connects', await until(async () => (await inbound(ava)).energy > 0.001 && (await inbound(dan)).energy > 0.001, 20000) && psql('select count(*) from calls') === '1');
// block during a call
await dan.client.rpc('block_user', { p_user: id('ava') }); ok('block', 'blocking ends the call within one check-in', await until(async () => latest() === 'ended', 20000) && await gone(ava) && await gone(dan));
const r = await ava.client.rpc('start_call', { p_kind: 'direct', p_target: id('dan'), p_video: false }); ok('block', 'and they cannot be called', r.error?.message === 'CALL_NOT_AVAILABLE'); await dan.client.rpc('unblock_user', { p_user: id('ava') });

// group, three people
const { data: gid } = await ava.client.rpc('create_group', { p_name: 'Callers', p_members: [id('ben'), id('dan')] });
await Promise.all([ava.openGroup('Callers'), dan.go('/'), ben.go('/')]); await ava.btn('Video call').waitFor(); await sleep(2500); await ava.btn('Video call').click();
ok('group', 'rings everyone', await incoming(dan) && await incoming(ben)); await ben.shot('c09-group-incoming'); await inCard(dan, 'Accept').click(); await card(ben).getByRole('button', { name: 'Answer with audio only' }).click();
ok('group', 'three people see and hear each other', await until(async () => (await inbound(ava)).frames > 20 && (await inbound(ben)).frames > 40 && (await inbound(dan)).audioPackets > 60, 25000), { ava: await inbound(ava), ben: await inbound(ben), dan: await inbound(dan) });
if ((await inbound(ben)).frames <= 40) console.log('DIAG', JSON.stringify({ ava: await why(ava), dan: await why(dan), ben: await why(ben), row: latest('kind, video, status') }));
await room(ava).getByRole('button', { name: 'People in this call' }).click(); ok('group', 'the list shows who is in', await room(ava).getByText('In the call').count() === 3); await ava.shot('c10-group');
await room(dan).getByRole('button', { name: 'Hang up' }).click(); await sleep(1500); ok('group', 'one leaving does not end it', latest() === 'active' && await room(ben).count() === 1);
await dan.openGroup('Callers'); ok('group', 'they can come back with Join call', await dan.btn('Join video call').waitFor({ timeout: 8000 }).then(() => true, () => false)); await dan.btn('Join video call').click(); ok('group', 'and are connected again', await until(async () => (await inbound(dan)).frames > 10, 20000));
const callId = latest('id'); const benTok = (await fn(ben.client, { action: 'token', callId })).status;
await ava.client.rpc('remove_group_member', { p_group: gid, p_user: id('ben') });
ok('removed', 'removed from the group: out of the room, even with a valid token', benTok === 200 && await until(async () => await room(ben).count() === 0, 25000) && (await fn(ben.client, { action: 'token', callId })).status === 403 && await micsOn(ben) === 0);
const eve = await signIn('eve'); ok('access', 'an outsider gets no token and sees no call', (await fn(eve, { action: 'token', callId })).status === 403 && (await eve.from('calls').select('id')).data.length === 0 && (await eve.rpc('join_call', { p_call: callId })).error !== null);
ok('access', 'nobody can write call rows directly', (await dan.client.from('call_participants').update({ state: 'joined' }).eq('call_id', callId)).error !== null && (await dan.client.from('calls').insert({ kind: 'direct', user_a: id('ava'), user_b: id('dan') })).error !== null);
await room(ava).getByRole('button', { name: 'End for everyone' }).click().catch(() => {}); await room(ava).getByRole('button', { name: /End for everyone|Tap again/ }).first().click();
ok('group', 'the owner can end it for everyone', await gone(dan) && await gone(ava) && latest() === 'ended', latest('status, end_reason'));

// outing
const trip = psql(`insert into collaborative_trips(title, created_by) values ('Casbah walk','${id('ava')}') returning id`); psql(`insert into trip_participants(trip_id,user_id,role) values('${trip}','${id('ava')}','owner'),('${trip}','${id('ben')}','viewer') on conflict do nothing`);
if (trip) { reset(); await ava.go(`/outings/${trip}`); await ava.btn('Audio call').waitFor({ timeout: 12000 }); await ava.shot('c11-outing'); await ben.go('/'); await sleep(2500); await ava.btn('Audio call').click(); ok('outing', 'calling an outing rings the people on it', await incoming(ben)); await inCard(ben, 'Accept').click(); ok('outing', 'and connects', await until(async () => (await inbound(ben)).energy > 0.001, 20000));
  // closing the tab
  await ben.page.close(); ok('gone', 'closing the tab leaves the call at once', await until(async () => psql(`select state from call_participants where user_id='${id('ben')}' order by invited_at desc limit 1`) === 'left', 6000)); await room(ava).getByRole('button', { name: 'Hang up' }).click(); ok('gone', 'and an empty call ends', await until(async () => latest() === 'ended', 6000)); } else ok('outing', 'a shared outing exists in the seed', false);

// a vanished app, the preference, permission refused
psql(`insert into calls(kind,user_a,user_b,started_by,status,answered_at) values('direct',least('${id('ava')}'::uuid,'${id('dan')}'),greatest('${id('ava')}'::uuid,'${id('dan')}'),'${id('ava')}','active',now()-interval '5 min'); insert into call_participants(call_id,user_id,state,joined_at,last_seen_at) select id,'${id('ava')}','joined',now()-interval '5 min',now()-interval '1 min' from calls where status='active'; select sweep_calls()`);
ok('stale', 'a call nobody is really in is ended by the sweep', latest() === 'ended');
psql(`insert into user_settings(user_id,allow_calls) values('${id('dan')}',false) on conflict(user_id) do update set allow_calls=false`); ok('privacy', 'someone who turned calls off cannot be rung', (await ava.client.rpc('start_call', { p_kind: 'direct', p_target: id('dan') })).error?.message === 'CALL_NOT_AVAILABLE'); psql(`update user_settings set allow_calls=true`);
const cleo = await person('cleo', 8081, false, { media: false }); await cleo.client.rpc('create_group', { p_name: 'NoMic', p_members: [id('ava')] }); await cleo.openGroup('NoMic'); await cleo.btn('Video call').waitFor(); const n = psql('select count(*) from calls'); await cleo.btn('Video call').click();
ok('permission', 'a refused microphone is explained, and nobody was rung', await cleo.sees("Purday can't use your microphone. Allow it in your browser's site settings, then call again.", 8000) && psql('select count(*) from calls') === n); await cleo.shot('c12-denied');
psql(`delete from group_chats; delete from collaborative_trips where id='${trip}'; update call_settings set enabled=false`); reset();
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5)); ok('isolation', 'hosts tried outside this machine', outside.size === 0, [...outside].join() || 'none');
await close(); finish('calls suite');
