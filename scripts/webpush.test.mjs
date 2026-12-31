// Closed-app alerts: the sealing matches the published standard, only browsers' own carriers are ever called, and no private
// message reaches a lock screen. Invented people; nothing is sent.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
import { seal, signFor, sendWeb, carrierOk, fromB64, toB64, jwk } from '../supabase/functions/deliver-push/webpush.js';
import { say } from '../supabase/functions/deliver-push/words.js'; import { wordlist } from './web/push-words.mjs';
// RFC 8291, section 5: the worked example
const V = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg', pub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' };
assert.equal(toB64(await seal('When I grow up, I want to be a watermelon', V.p256dh, V.auth, V)), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const pub = toB64(await crypto.subtle.exportKey('raw', k.publicKey)); const d = (await crypto.subtle.exportKey('jwk', k.privateKey)).d; const keys = { pub, d, contact: 'mailto:hello@purday.app' };
const h = await signFor('https://fcm.googleapis.com/fcm/send/abc', keys); const [, a, b, s] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=/.exec(h);
assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', jwk(pub), { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']), fromB64(s), new TextEncoder().encode(`${a}.${b}`)));
const claims = JSON.parse(new TextDecoder().decode(fromB64(b))); assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.ok(claims.exp * 1000 - Date.now() < 86400e3);
for (const u of ['https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?token=x']) assert.ok(carrierOk(u), u);
for (const u of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.example/x', 'https://evil.example/fcm.googleapis.com', 'https://127.0.0.1/x', 'https://evilpush.apple.com.x/x', 'https://notpush.apple.com/x', 'https://a@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) assert.ok(!carrierOk(u), u);
const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: V.p256dh, auth: V.auth }; let seen;
const reply = (status) => async (u, o) => { seen = o; return new Response(null, { status }); };
for (const [st, r] of [[201, 'sent'], [410, 'gone'], [404, 'gone'], [429, 'later'], [503, 'later'], [403, 'refused']]) assert.equal(await sendWeb(sub, { title: 'x' }, keys, reply(st)), r);
assert.equal(seen.redirect, 'manual'); assert.ok(!Buffer.from(seen.body).includes('title')); assert.equal(await sendWeb(sub, {}, keys, async () => { throw new Error('line'); }), 'later');
assert.equal(await sendWeb({ ...sub, endpoint: 'https://evil.example/x' }, {}, keys, () => { throw new Error('must not be called'); }), 'gone');
// words
for (const l of ['en', 'fr', 'ar', 'xx']) for (const n of [
  { type: 'message', title: 'Amina B sent you a message', body: 'my secret', payload: {} }, { type: 'message', title: 'Something else', body: 'my secret' }, { type: 'message_request', title: 'Amina B sent you a message request', body: 'my secret' }, { type: 'group_message', title: 'Trip crew', body: 'Amina B: my secret' }, { type: 'trip_message', title: 'Tipaza day', body: 'Amina B: my secret' }]) { const w = say(n, l); assert.ok(!/secret/.test(JSON.stringify(w)), l); assert.ok(w.title.length > 3); }
assert.equal(say({ type: 'message', title: 'Amina B sent you a message' }, 'fr').title, 'Amina B vous a envoyé un message'); assert.equal(say({ type: 'call_missed', title: 'Amina B', body: null }, 'en').title, 'Missed call from Amina B');
assert.equal(say({ type: 'event_change', title: 'x', payload: { change: 'cancelled', event: 'Concert' } }, 'en').title, 'Cancelled: Concert'); assert.deepEqual(say({ type: 'event_reminder', title: 'Tomorrow: Concert', body: '18:00' }, 'en'), { title: 'Tomorrow: Concert', body: '18:00' });
const load = (l) => { const m = createRequire(path.join(process.cwd(), 'x.js'))(path.join(process.argv[2], `lib/i18n/strings.${l}.js`)); return m.default ?? m; };
assert.equal(fs.readFileSync('supabase/functions/deliver-push/wordlist.js', 'utf8').replace(/\r\n/g, '\n'), wordlist(load), 'run: node scripts/web/push-words.mjs');
for (const f of ['webpush.js', 'words.js', 'wordlist.js', 'index.ts']) assert.ok(/^[\x00-\x7f]*$/.test(fs.readFileSync(`supabase/functions/deliver-push/${f}`, 'utf8')), `${f} must be plain ASCII to deploy`);
console.log('webpush: all good');
