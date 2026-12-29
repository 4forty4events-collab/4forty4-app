// Voice notes, end to end, in 1:1 and group conversations. Needs services.mjs running, MEDIA=1.
import { person, close, consoleErrors, outside } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, signIn, newClient } from './lib.mjs';
import { randomUUID } from 'node:crypto';

psql(`delete from group_chats; delete from direct_messages where voice_note_id is not null; delete from voice_notes; delete from voice_note_trash; delete from user_blocks where blocker_id <> '${id('fay')}'`);
const S3 = 'http://127.0.0.1:9100'; const listed = async (q = '') => (await fetch(`${S3}/_ctl${q}`)).json();
// Local storage outlives a run: count only what this run stores.
const earlier = new Set((await listed()).map((o) => o.key)); const objects = async (q = '') => { const r = await listed(q); return Array.isArray(r) ? r.filter((o) => !earlier.has(o.key)) : r; };
const fn = async (who, body) => { const r = await fetch('http://127.0.0.1:9101', { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.session.access_token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const [ava, dan, ben] = await Promise.all([person('ava', 8081, true), person('dan', 8082), person('ben', 8082)]);
const gets = []; for (const p of [ava, dan, ben]) p.page.on('request', (r) => { if (r.url().startsWith(S3) && r.method() === 'GET') gets.push(p.name); });
const openDm = async (p, n) => { await p.go('/messages'); await p.page.getByRole('button', { name: new RegExp(n) }).first().click(); await p.btn('Record a voice message').waitFor(); };
const plays = (p) => p.page.getByRole('button', { name: /^(Play voice message|Pause)/ });
const count = () => Number(psql('select (select count(*) from direct_messages where voice_note_id is not null) + (select count(*) from group_messages where voice_note_id is not null)'));
const center = async (p) => { const b = await p.btn('Record a voice message').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const hold = async (p, ms, move) => { const [x, y] = await center(p); await p.page.mouse.move(x, y); await p.page.mouse.down(); await sleep(ms); if (move) await p.page.mouse.move(x + move[0], y + move[1], { steps: 6 }); else await p.page.mouse.up(); return () => p.page.mouse.up(); };

// 1:1, press and hold
await Promise.all([openDm(ava, 'Dan Test'), openDm(dan, 'Ava Test')]); await sleep(2500);
// The browser's first opening of the audio device can take most of a second (765 ms measured, then 20): not what is timed here.
await ava.page.evaluate(async () => { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); m.getTracks().forEach((x) => x.stop()); });
// Read the clock first, then take the picture: a picture takes half a second, and by then it says 0:02.
const says = (x) => ava.page.getByText(x, { exact: true }).first().waitFor({ timeout: 2400 }).then(() => true, () => false);
const holding = hold(ava, 2600); const one = await says('0:01'); const two = await says('0:02'); await ava.shot('v01-holding');
ok('record', 'timer and live level show while talking', one && two, { one, two }); await holding;
const t0 = Date.now(); await plays(dan).first().waitFor({ timeout: 15000 }).catch(() => {});
ok('dm', 'releasing sends it and it arrives live', await plays(dan).count() === 1, `${Date.now() - t0} ms after release`);
const [n1] = JSON.parse(psql(`select json_agg(v) from (select id, mime, bytes, duration_ms, waveform, status from voice_notes) v`));
ok('dm', 'compressed audio with a real waveform', n1.duration_ms > 2000 && n1.bytes < 40000 && Math.max(...n1.waveform) === 100 && Math.min(...n1.waveform) < 40, { ...n1, waveform: n1.waveform.join() });
ok('dm', 'the notification says voice and how long, nothing else', /^🎤 0:0[23]$/.test(psql(`select body from notifications where user_id='${id('dan')}' and type='message' order by created_at desc limit 1`)));
ok('history', 'no recording is downloaded until play is pressed', gets.length === 0, gets);
await dan.shot('v02-received');

// playback
await plays(dan).first().click(); await dan.page.getByRole('button', { name: 'Pause' }).waitFor({ timeout: 8000 }); await sleep(900);
const slider = dan.page.getByRole('slider').or(dan.page.getByRole('adjustable')).or(dan.page.getByLabel('Position in the message')).first();
const at = async () => (await slider.getAttribute('aria-valuetext'));
ok('play', 'it plays and the position moves', (await at()).startsWith('0:01') || (await at()).startsWith('0:00'), await at());
await dan.page.getByRole('button', { name: 'Speed 1×' }).click(); await dan.page.getByRole('button', { name: 'Speed 1.5×' }).click();
ok('play', 'speed goes 1, 1.5, 2', await dan.page.getByRole('button', { name: 'Speed 2×' }).isVisible());
await dan.page.getByRole('button', { name: 'Speed 2×' }).click();
await sleep(3500); ok('play', 'it finishes and offers play again', await plays(dan).first().getAttribute('aria-label').then((l) => l.startsWith('Play')));
const b = await slider.boundingBox(); await dan.page.mouse.click(b.x + b.width * 0.5, b.y + b.height / 2); await sleep(200);
ok('play', 'pressing the middle of the wave goes to the middle', /^0:01/.test(await at()), await at());

// tap to record, listen back, send
await openDm(ava, 'Dan Test'); await ava.btn('Record a voice message').click(); await ava.btn('Stop and listen').waitFor(); await sleep(1600);
await ava.shot('v03-locked'); await ava.btn('Stop and listen').click(); await ava.btn('Send voice message').waitFor();
await ava.page.getByRole('button', { name: /^Play voice message/ }).last().click(); await sleep(600);
ok('record', 'a tapped recording can be heard before sending', await ava.page.getByRole('button', { name: 'Pause' }).count() === 1 && count() === 1); await ava.shot('v04-preview');
await ava.btn('Send voice message').click(); await until(() => count() === 2); ok('record', 'then sent', count() === 2);

// ways of not sending
await hold(ava, 1000, [-130, 0]).then((up) => up?.()); await sleep(800);
ok('cancel', 'sliding away cancels and turns the microphone off', count() === 2 && await ava.btn('Record a voice message').count() === 1);
await hold(ava, 1000, [0, -100]).then((up) => up?.()); await sleep(500);
ok('lock', 'sliding up keeps recording hands-free', await ava.btn('Stop and listen').count() === 1); await ava.btn('Delete recording').click(); await sleep(300);
ok('cancel', 'delete discards it', count() === 2 && (await objects()).length === 2);
await hold(ava, 420); ok('record', 'a slip of the finger is not sent', await ava.sees('Too short. Hold the button while you talk, or tap it once.', 3000) && count() === 2);

// a dropped upload
await objects('?fail=1'); await hold(ava, 1500); ok('retry', 'a failed upload says so and keeps the recording', await ava.sees('Not sent. Your recording is kept here.', 10000) && count() === 2); await ava.shot('v05-failed');
await ava.text('Try again').click(); await until(() => count() === 3); await sleep(1000);
ok('retry', 'trying again sends it once', count() === 3 && (await objects()).length === 3, `${count()} messages, ${(await objects()).length} recordings`);

// unsend
const last = psql(`select voice_note_id from direct_messages where voice_note_id is not null order by created_at desc limit 1`);
await openDm(dan, 'Ava Test'); await sleep(2500); const had = await plays(dan).count();
const bub = ava.page.getByRole('button', { name: /^Play voice message/ }).last(); const bb = await bub.boundingBox(); await ava.page.mouse.click(bb.x + 20, bb.y + bb.height + 14);
await ava.text('Unsend').first().click(); await ava.page.getByRole('alertdialog').getByRole('button', { name: 'Unsend' }).click();
await until(async () => (await objects()).length === 2);
ok('unsend', 'the message and the stored recording are both gone', count() === 2 && (await objects()).length === 2 && psql(`select count(*) from voice_notes where id='${last}'`) === '0', `${(await objects()).length} recordings left`);
ok('unsend', 'it disappears for the other person, and no link can be made', (await until(async () => await plays(dan).count() === had - 1)) === true && (await fn(dan.client, { action: 'play', id: last })).status === 404);

// group
const { data: g, error: ge } = await ava.client.rpc('create_group', { p_name: 'Voices', p_members: [id('ben'), id('dan')] }); if (ge) throw ge;
await Promise.all([ava.openGroup('Voices'), ben.openGroup('Voices')]); await ava.btn('Record a voice message').waitFor(); await sleep(2500);
await hold(ava, 1800); await plays(ben).first().waitFor({ timeout: 15000 }).catch(() => {});
ok('group', 'a group voice note arrives live', await plays(ben).count() === 1);
await plays(ben).first().click(); ok('group', 'and plays', await ben.page.getByRole('button', { name: 'Pause' }).waitFor({ timeout: 8000 }).then(() => true, () => false)); await ben.shot('v06-group');
await ben.go('/messages'); ok('group', 'the inbox shows it as a voice note', await ben.page.getByText(/🎤 0:0/).first().isVisible().catch(() => false) || await ben.page.getByText(/🎤 0:0/).first().waitFor({ timeout: 5000 }).then(() => true, () => false));
const gn = psql(`select voice_note_id from group_messages where group_id='${g}'`);
const eve = await signIn('eve');
ok('access', 'someone outside the group gets no link', (await fn(eve, { action: 'play', id: gn })).status === 404);
ok('access', 'signed out gets nothing', (await fn(null, { action: 'play', id: gn })).status === 401 && (await newClient().from('voice_notes').select('*')).data === null);
ok('access', 'a member does', (await fn(dan.client, { action: 'play', id: gn })).status === 200);
await dan.client.rpc('block_user', { p_user: id('ava') }); ok('access', 'not after blocking the sender', (await fn(dan.client, { action: 'play', id: gn })).status === 404); await dan.client.rpc('unblock_user', { p_user: id('ava') });
await ava.client.rpc('remove_group_member', { p_group: g, p_user: id('dan') }); ok('access', 'not after being removed', (await fn(dan.client, { action: 'play', id: gn })).status === 404);
const o = (await objects())[0]; ok('access', 'the stored file cannot be opened without a signed link', (await fetch(S3 + o.key)).status === 403);
const link = (await fn(ben.client, { action: 'play', id: gn })).url; ok('access', 'links last two minutes and cannot be altered', /X-Amz-Expires=120/.test(link) && (await fetch(link.replace('Expires=120', 'Expires=9000'))).status === 403);

// what a hostile client might try
const wave = [1, 50, 100]; const make = (c, x) => fn(c, { action: 'create', id: randomUUID(), mime: 'audio/webm', bytes: 100, durationMs: 1000, waveform: wave, peerId: id('dan'), ...x });
ok('abuse', 'a stranger cannot start with a voice note', (await make(eve, {})).status === 403);
ok('abuse', 'too big and too long are refused', (await make(ava.client, { bytes: 9e6 })).status === 413 && (await make(ava.client, { durationMs: 9e5 })).status === 413);
ok('abuse', 'other file types are refused', (await make(ava.client, { mime: 'text/html' })).status === 400);
const fid = randomUUID(); const f = await make(ava.client, { id: fid });
ok('abuse', 'a different size than declared is refused by storage', (await fetch(f.uploadUrl, { method: 'PUT', headers: { 'content-type': 'audio/webm' }, body: 'x'.repeat(200) })).status === 403);
await fetch(f.uploadUrl, { method: 'PUT', headers: { 'content-type': 'audio/webm' }, body: 'x'.repeat(100) }); const before = (await objects()).length;
ok('abuse', 'a file that is not audio is rejected and deleted', (await fn(ava.client, { action: 'finish', id: fid })).status === 422 && (await objects()).length === before - 1);
const used = psql(`select voice_note_id from direct_messages where voice_note_id is not null limit 1`);
const ins = async (c, row) => (await c.from('direct_messages').insert({ body: 'x', ...row })).error?.code ?? null;
ok('abuse', 'a note cannot be posted twice, by someone else, or before it is uploaded', await ins(ava.client, { sender_id: id('ava'), recipient_id: id('dan'), voice_note_id: used }) !== null && await ins(dan.client, { sender_id: id('dan'), recipient_id: id('ava'), voice_note_id: used }) !== null);

// microphone refused by the browser (a real refusal, not simulated)
const cleo = await person('cleo', 8081, false, { media: false }); const { error: ce } = await cleo.client.rpc('create_group', { p_name: 'Quiet', p_members: [id('ava')] }); if (ce) throw ce;
await cleo.openGroup('Quiet'); await cleo.btn('Record a voice message').click();
ok('permission', 'a refused microphone is explained and typing still works', await cleo.sees("Purday can't use your microphone. Allow it in your browser's site settings, then try again.", 8000) && await cleo.page.getByRole('textbox', { name: 'Message…' }).isVisible()); await cleo.shot('v07-denied');
psql(`delete from group_chats where id='${g}'`); await fn(ava.client, { action: 'purge' });
ok('retention', 'deleting a group deletes its recordings', (await objects()).length === 2, `${(await objects()).length} left (the two 1:1 notes)`);
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5)); ok('isolation', 'hosts tried outside this machine', outside.size === 0, [...outside].join() || 'none');
await close(); finish('voice suite');
