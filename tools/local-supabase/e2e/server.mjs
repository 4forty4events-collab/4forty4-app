// Permissions and per-subscriber Realtime through the real PostgREST / Auth / Realtime
// services, with one signed-in supabase-js client per person. Rows 2, 3, 10, 13 (server half).
import { signIn, newClient, id, ok, finish, sleep, until, psql } from './lib.mjs';

const [ava, ben, cleo, dan, eve, fay] = await Promise.all(['ava', 'ben', 'cleo', 'dan', 'eve', 'fay'].map(signIn));
const anon = newClient();
const mk = async (c, name, ids) => { const { data, error } = await c.rpc('create_group', { p_name: name, p_members: ids }); if (error) throw error; return data; };
const code = (r) => r.error?.code ?? null;

// -- who may be added
ok(2, 'a stranger (eve) is refused', code(await ava.rpc('create_group', { p_name: 'x', p_members: [id('eve')] })) === '42501');
ok(2, 'someone who blocked you (fay) is refused', code(await ava.rpc('create_group', { p_name: 'x', p_members: [id('fay')] })) === '42501');
ok(2, 'a refused create leaves no group behind', psql(`select count(*) from group_chats where name = 'x'`) === '0');

const g = await mk(ben, 'Server suite', [id('ava'), id('cleo')]);

// -- Realtime: one listener each, for every event, with no filter
const heard = {}; const subs = [];
const listen = (c, who) => new Promise((res, rej) => {
  heard[who] = [];
  const ch = c.channel(`t:${who}:${Math.random()}`).on('postgres_changes', { event: '*', schema: 'public', table: 'group_messages' },
    (p) => heard[who].push({ type: p.eventType, id: p.new?.id ?? null, body: p.new?.body ?? null, old: p.old, at: Date.now() }));
  ch.subscribe((s, e) => { if (s === 'SUBSCRIBED') res(); if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') rej(new Error(`${who}: ${s} ${e ?? ''}`)); });
  subs.push([c, ch]);
});
await Promise.all([listen(ava, 'ava'), listen(ben, 'ben'), listen(cleo, 'cleo'), listen(eve, 'eve'), listen(anon, 'anon')]);
await sleep(3000); // the server registers postgres_changes shortly after SUBSCRIBED
const say = async (c, body, grp = g) => { const t = Date.now(); const { error } = await c.from('group_messages').insert({ group_id: grp, sender_id: id(c.who), body }); if (error) throw error; return t; };
const got = (who, body) => heard[who].find((e) => e.type === 'INSERT' && e.body === body);

for (const n of [1, 2, 3]) {
  const t = await say(ben, `live ${n}`);
  await until(() => got('ava', `live ${n}`) && got('cleo', `live ${n}`));
  const a = got('ava', `live ${n}`); const c = got('cleo', `live ${n}`);
  ok(3, `message ${n} pushed to both members`, a && c, `ava ${a ? a.at - t : '-'} ms, cleo ${c ? c.at - t : '-'} ms`);
}
await sleep(1500);
ok(3, 'non-member received no message', !heard.eve.some((e) => e.type === 'INSERT' || e.body), heard.eve);
ok(3, 'signed-out listener received no message', !heard.anon.some((e) => e.type === 'INSERT' || e.body), heard.anon);

// -- blocking inside a group (either direction hides messages, the existing block rule)
{ const { error } = await cleo.rpc('block_user', { p_user: id('ben') }); if (error) throw error; }
const n0 = psql(`select count(*) from notifications where user_id='${id('cleo')}' and type='group_message' and body like '%while blocked%'`);
await say(ben, 'while blocked'); await until(() => got('ava', 'while blocked')); await sleep(1500);
ok('blocks', 'the other member still gets it live', !!got('ava', 'while blocked'));
ok('blocks', 'the blocker gets no live message', !got('cleo', 'while blocked'));
ok('blocks', 'the blocker cannot read it', (await cleo.from('group_messages').select('id').eq('body', 'while blocked')).data.length === 0);
ok('blocks', 'the blocker gets no notification', n0 === '0' && psql(`select count(*) from notifications where user_id='${id('cleo')}' and type='group_message' and body like '%while blocked%'`) === '0');
{ const { error } = await cleo.rpc('unblock_user', { p_user: id('ben') }); if (error) throw error; }
ok('blocks', 'after unblocking it is readable again', (await cleo.from('group_messages').select('id').eq('body', 'while blocked')).data.length === 1);
{ const { error } = await ben.from('follows').upsert({ follower_id: id('ben'), following_id: id('cleo') }, { ignoreDuplicates: true }); if (error) throw error; }

// -- unsend, live
const { data: [m1] } = await ben.from('group_messages').select('id').eq('body', 'live 1');
await ben.from('group_messages').delete().eq('id', m1.id);
await until(() => heard.ava.some((e) => e.type === 'DELETE'));
ok(12, 'unsend reaches members live', heard.ava.some((e) => e.type === 'DELETE' && e.old?.id === m1.id), heard.ava.filter((e) => e.type === 'DELETE').map((e) => e.old));
await sleep(800);
const leak = heard.eve.filter((e) => e.type === 'DELETE');
ok(12, 'a DELETE carries only the id, never text, sender or group', [...leak, ...heard.anon, ...heard.ava.filter((e) => e.type === 'DELETE')].every((e) => Object.keys(e.old ?? {}).every((k) => k === 'id')), { eve: leak.map((e) => e.old), anon: heard.anon.map((e) => e.old) });

// -- non-member and signed-out access
for (const t of ['group_chats', 'group_members', 'group_messages']) {
  const r = await eve.from(t).select('*'); ok(10, `eve reads 0 rows from ${t}`, !r.error && r.data.length === 0, r.data?.length ?? r.error);
  const a = await anon.from(t).select('*'); ok(10, `signed-out read of ${t} returns nothing (${psql(`select count(*) from ${t}`)} rows exist)`, code(a) === '42501' || a.data?.length === 0, code(a) ?? `${a.data?.length} rows`);
}
const calls = [
  ['add_group_members', { p_group: g, p_members: [id('eve')] }], ['remove_group_member', { p_group: g, p_user: id('ava') }],
  ['rename_group', { p_group: g, p_name: 'pwned' }], ['set_group_role', { p_group: g, p_user: id('eve'), p_role: 'admin' }],
  ['transfer_group_ownership', { p_group: g, p_user: id('eve') }],
];
for (const [fn, args] of calls) { const r = await eve.rpc(fn, args); ok(10, `eve ${fn} refused`, code(r) === '42501', `${code(r)} ${r.error?.message}`); }
for (const [fn, args] of [['leave_group', { p_group: g }], ['mark_group_read', { p_group: g }], ['set_group_muted', { p_group: g, p_muted: true }]]) await eve.rpc(fn, args);
ok(10, 'eve can_add_to_group not callable', ['42501', 'PGRST202'].includes(code(await eve.rpc('can_add_to_group', { p_actor: id('ava'), p_target: id('ben') }))));
ok(10, 'eve cannot post', code(await eve.from('group_messages').insert({ group_id: g, sender_id: id('eve'), body: 'hi' })) === '42501');
ok(10, 'ava cannot post as ben', code(await ava.from('group_messages').insert({ group_id: g, sender_id: id('ben'), body: 'forged' })) === '42501');
ok(10, 'eve cannot insert herself as a member', code(await eve.from('group_members').insert({ group_id: g, user_id: id('eve') })) === '42501');
ok(10, 'a member cannot promote herself by UPDATE', code(await ava.from('group_members').update({ role: 'owner' }).eq('user_id', id('ava')).eq('group_id', g)) === '42501');
ok(10, 'a member cannot backdate a message', code(await ava.from('group_messages').insert({ group_id: g, sender_id: id('ava'), body: 'old', created_at: '2020-01-01' })) === '42501');
ok(10, 'messages cannot be edited', code(await ben.from('group_messages').update({ body: 'edited' }).eq('body', 'live 2')) === '42501');
await ava.from('group_messages').delete().eq('body', 'live 2');
ok(10, "a member cannot delete someone else's message", psql(`select count(*) from group_messages where body='live 2'`) === '1');
const st = psql(`select name||'/'||(select string_agg(p.full_name||':'||m.role, ',' order by p.full_name) from group_members m join profiles p on p.id=m.user_id where m.group_id=g.id) from group_chats g where id='${g}'`);
ok(10, 'the group is unchanged after every attempt', st === 'Server suite/Ava Test:member,Ben Test:owner,Cleo Test:member', st);
for (const fn of ['create_group']) ok(10, `signed-out ${fn} refused`, code(await anon.rpc(fn, { p_name: 'y', p_members: [id('ava')] })) === '42501');

// -- a removed member with a socket already open
const before = heard.cleo.length;
{ const { error } = await ben.rpc('remove_group_member', { p_group: g, p_user: id('cleo') }); if (error) throw error; }
await say(ben, 'after removal'); await until(() => got('ava', 'after removal')); await sleep(1500);
ok(9, 'a removed member hears nothing more on an already-open socket', !!got('ava', 'after removal') && !got('cleo', 'after removal'), heard.cleo.slice(before));
ok(9, 'and can read nothing', (await cleo.from('group_messages').select('id').eq('group_id', g)).data.length === 0);

for (const [c, ch] of subs) await c.removeChannel(ch);
await ben.rpc('remove_group_member', { p_group: g, p_user: id('ava') }); await ben.rpc('leave_group', { p_group: g });
ok('cleanup', 'last person out deletes the group and its messages', psql(`select (select count(*) from group_chats where id='${g}')||'/'||(select count(*) from group_messages where group_id='${g}')`) === '0/0');
finish('server + Realtime suite');
