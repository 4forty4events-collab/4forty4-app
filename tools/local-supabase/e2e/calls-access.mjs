// Who can get a call token. No browsers: the real function, the real database rules and a real
// LiveKit server with automatic room creation off. Needs services.mjs and livekit.sh.
import { id, ok, finish, psql, signIn, sleep } from './lib.mjs';
const FN = 'http://127.0.0.1:9102'; const LK = 'http://127.0.0.1:7880';
const post = async (body, auth) => { const r = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const [ava, ben, dan, eve] = await Promise.all(['ava', 'ben', 'dan', 'eve'].map(signIn));
const tok = {}; for (const [n, c] of Object.entries({ ava, ben, dan, eve })) tok[n] = `Bearer ${(await c.auth.getSession()).data.session.access_token}`;
const ask = (n, callId, action = 'token') => post({ action, callId }, tok[n]); const clear = () => psql('delete from call_token_requests');
const enters = async (t) => (await fetch(`${LK}/rtc/validate?access_token=${t}`)).status; const claims = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url'));
const start = async (c, kind, target) => { const r = await c.rpc('start_call', { p_kind: kind, p_target: target, p_video: false }); if (r.error) return r.error.message; return r.data.callId; };
const reset = () => psql(`delete from calls; delete from call_token_requests; delete from user_blocks where blocker_id in ('${id('ava')}','${id('ben')}','${id('dan')}')`);
reset(); psql(`update call_settings set enabled = true, allowed_kinds = '{direct,group,outing}', video_allowed = true, user_daily_minutes = 120; update user_settings set allow_calls = true; delete from collaborative_trips where title = 'Essai appel'`);
const trip = psql(`insert into collaborative_trips (title, created_by) values ('Essai appel', '${id('ava')}') returning id`).split('\n')[0];
psql(`insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ava')}', 'owner'), ('${trip}', '${id('ben')}', 'viewer') on conflict do nothing`);

const call = await start(ava, 'outing', trip); const ghost = '00000000-0000-4000-8000-000000000000';
ok('sign-in', 'no sign-in, or an invented one, is refused before anything else', (await post({ action: 'token', callId: call })).status === 401 && (await post({ action: 'token', callId: call }, 'Bearer nonsense')).status === 401 && (await post({ action: 'nonsense' })).status === 401);
const a = await ask('ava', call); const c = a.token ? claims(a.token) : {};
ok('token', 'someone in the call gets one that LiveKit accepts', a.status === 200 && await enters(a.token) === 200, a.status);
ok('token', 'it lasts 2 minutes, for this one room and this one person', c.exp - c.nbf <= 135 && c.sub === id('ava') && c.video?.room === `call-${call}` && !c.video.roomCreate && !c.video.roomAdmin && !c.video.roomList, { seconds: c.exp - c.nbf, video: c.video });
const forged = a.token.split('.'); forged[1] = Buffer.from(JSON.stringify({ ...c, video: { ...c.video, room: 'call-other' } })).toString('base64url');
ok('token', 'changing the room breaks it', await enters(forged.join('.')) === 401);
ok('member', 'someone outside the outing gets none', (await ask('eve', call)).status === 403 && (await ask('eve', call, 'sync')).status === 403);
ok('member', 'someone invited who has not answered gets none yet', (await ask('ben', call)).status === 403); await ben.rpc('join_call', { p_call: call }); ok('member', 'and does once they join', (await ask('ben', call)).status === 200);
ok('member', 'a call that does not exist gives none', (await ask('ava', ghost)).status === 403);
psql(`delete from trip_participants where trip_id = '${trip}' and user_id = '${id('ben')}'`); ok('member', 'taken off the outing: none, from that moment', (await ask('ben', call)).status === 403); psql(`insert into trip_participants (trip_id, user_id, role) values ('${trip}', '${id('ben')}', 'viewer')`);

for (const st of ['completed', 'cancelled']) {
  reset(); psql(`update collaborative_trips set status = 'live' where id = '${trip}'`); const k = await start(ava, 'outing', trip); const before = (await ask('ava', k)).status; psql(`update collaborative_trips set status = '${st}' where id = '${trip}'`);
  ok('outing', `${st}: no token, even during a call`, before === 200 && (await ask('ava', k)).status === 403); const beat = await ava.rpc('call_heartbeat', { p_call: k });
  ok('outing', `${st}: the running call ends, and says why`, beat.data?.status === 'ended' && psql(`select end_reason from calls where id = '${k}'`) === 'outing_over', beat.data); ok('outing', `${st}: a new call is refused`, await start(ava, 'outing', trip) === 'CALL_NOT_AVAILABLE');
}
reset(); const d = await start(ava, 'direct', id('dan')); await dan.rpc('join_call', { p_call: d }); const pre = await ask('dan', d); await dan.rpc('block_user', { p_user: id('ava') });
ok('block', 'a block stops tokens for both, during a call', pre.status === 200 && (await ask('ava', d)).status === 403 && (await ask('dan', d)).status === 403); await ava.rpc('call_heartbeat', { p_call: d });
ok('block', 'and neither can call the other', await start(ava, 'direct', id('dan')) === 'CALL_NOT_AVAILABLE' && await start(dan, 'direct', id('ava')) === 'CALL_NOT_AVAILABLE');
ok('ended', 'the ended call is cleared', (await ask('ava', d, 'sync')).closed === true); await sleep(500); const late = await enters(pre.token); ok('ended', 'a leftover token cannot reopen it', late >= 400, late);

reset(); const { data: g } = await ava.rpc('create_group', { p_name: 'Essai bloc', p_members: [id('dan'), id('ben')] }); const gc = await start(ava, 'group', g); await ben.rpc('join_call', { p_call: gc }); await dan.rpc('block_user', { p_user: id('ava') });
ok('block', 'in a shared group: the blocked pair cannot be in one call, others can', (await dan.rpc('join_call', { p_call: gc })).error !== null && (await ask('dan', gc)).status === 403 && (await ask('ben', gc)).status === 200 && (await ask('ava', gc)).status === 200); psql(`delete from group_chats where id = '${g}'`);
reset(); psql(`update collaborative_trips set status = 'active' where id = '${trip}'`); const r = await start(ava, 'outing', trip); const many = await Promise.all(Array.from({ length: 16 }, () => ask('ava', r)));
ok('limit', '16 at the same moment: 10 pass, the rest are refused', many.filter((x) => x.status === 200).length === 10 && many.filter((x) => x.status === 429).length === 6, many.map((x) => x.status).join(' '));
await ben.rpc('join_call', { p_call: r }); ok('limit', 'one person at the limit does not affect another', (await ask('ben', r)).status === 200); psql(`update call_token_requests set at = now() - interval '2 minutes'`); ok('limit', 'and it lifts after a minute', (await ask('ava', r)).status === 200);
ok('limit', 'nobody can clear their own count', (await ava.from('call_token_requests').delete().eq('user_id', id('ava'))).error !== null); clear();
psql('update call_settings set enabled = false'); const off = await ask('ava', r); ok('switch', 'switched off: no token, no joining, no starting', off.status === 403 && off.error === 'calls_off' && (await ben.rpc('join_call', { p_call: r })).error?.message === 'CALLS_OFF' && await start(ava, 'outing', trip) === 'CALLS_OFF', off);
psql('select sweep_calls()'); ok('switch', 'running calls end, and their rooms can still be cleared', psql(`select end_reason from calls where id = '${r}'`) === 'switched_off' && (await ask('ava', r, 'sync')).closed === true);

// outing sound calls only: what the switch opens as shipped
reset(); psql(`update call_settings set enabled = true`); const wide = await start(ava, 'direct', id('dan')); const out = await start(ben, 'outing', trip); psql(`update call_settings set allowed_kinds = default, video_allowed = default`);
ok('scope', 'as shipped it is outings and sound only', JSON.stringify(await post({ action: 'status' }, tok.ava)) === JSON.stringify({ status: 200, available: true, kinds: ['outing'], video: false, url: 'ws://127.0.0.1:7880' }), await post({ action: 'status' }, tok.ava));
ok('scope', 'narrowing it ends a 1:1 call at once and leaves the outing call', psql(`select status||coalesce(end_reason, '') from calls where id = '${wide}'`) === 'endedswitched_off' && psql(`select status from calls where id = '${out}'`) === 'ringing');
const s1 = await ask('ben', out); ok('scope', 'the token allows a microphone and no camera', s1.status === 200 && JSON.stringify(claims(s1.token).video.canPublishSources) === '["microphone"]');
const { data: g2 } = await ava.rpc('create_group', { p_name: 'Essai portée', p_members: [id('ben')] });
ok('scope', '1:1 and group calls are refused by the database', await start(ava, 'direct', id('dan')) === 'CALLS_OFF' && await start(ava, 'group', g2) === 'CALLS_OFF'); await ava.rpc('leave_call', { p_call: out }); psql('delete from calls');
ok('scope', 'so is an outing call with video', (await ava.rpc('start_call', { p_kind: 'outing', p_target: trip, p_video: true })).error?.message === 'CALLS_OFF' && psql('select count(*) from calls') === '0');
ok('scope', 'nobody can widen it themselves', (await ava.from('call_settings').update({ video_allowed: true }).eq('id', true)).error !== null); psql(`delete from group_chats where id = '${g2}'; update call_settings set enabled = false`);
reset(); psql(`delete from collaborative_trips where id = '${trip}'`); finish('call access');
