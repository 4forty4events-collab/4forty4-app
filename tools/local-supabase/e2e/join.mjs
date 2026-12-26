// Joining outings, checked at the database with separate accounts: public outings, invitation
// links, removal, blocks, surprises, chat, notifications and who may see a call.
import { signIn, newClient, id, ok, finish, psql, until, sleep } from './lib.mjs';
const [ava, ben, cleo, dan, eve, fay] = await Promise.all(['ava', 'ben', 'cleo', 'dan', 'eve', 'fay'].map(signIn)); const anon = newClient();
psql(`delete from collaborative_trips where title like 'J:%'; delete from trip_join_log; delete from notifications; delete from calls; update call_settings set enabled=true, allowed_kinds='{outing}', video_allowed=false; update user_settings set allow_calls=true`);
const make = async (c, title, extra = {}) => { const { data, error } = await c.rpc('create_group_trip', { p_title: `J:${title}`, p_market: 'DZ', ...extra }); if (error) throw error; return Array.isArray(data) ? data[0] : data; };
const card = async (c, a) => (await c.rpc('outing_card', a)).data; const join = (c, a) => c.rpc('join_outing', a);
const chat = async (c, t) => ((await c.from('trip_messages').select('body').eq('trip_id', t)).data ?? []).map((m) => m.body);
const say = (c, t, body) => c.from('trip_messages').insert({ trip_id: t, user_id: c.session.user.id, body });
const people = async (c, t) => ((await c.from('trip_participants').select('user_id, role').eq('trip_id', t)).data ?? []);

// ---- a public outing, someone the organiser has never met
const pub = await make(ava, 'Public walk'); await say(ava, pub.id, 'private planning');
ok('public', 'opened to the public by its organiser', !(await ava.rpc('set_trip_public', { p_trip: pub.id, p_public: true })).error); await say(ava, pub.id, 'welcome all');
let c = await card(anon, { p_trip: pub.id }); ok('public', 'signed out, its page shows name, organiser and that it is open', c.state === 'open' && c.title === 'J:Public walk' && c.organiser.name === 'Ava Test' && c.people === 1, c);
ok('looking', 'looking is not joining: no chat, no people, no writing, no call', (await chat(eve, pub.id)).length === 0 && (await chat(anon, pub.id)).length === 0 && (await people(eve, pub.id)).length === 0 && !!(await say(eve, pub.id, 'x')).error
  && (await eve.rpc('start_call', { p_kind: 'outing', p_target: pub.id, p_video: false })).error?.message === 'CALL_NOT_AVAILABLE');
ok('public', 'it is listed for everyone, signed in or not', (await eve.rpc('list_open_outings', { p_market: 'DZ' })).data.some((o) => o.id === pub.id && !o.joined) && (await anon.rpc('list_open_outings', {})).data.some((o) => o.id === pub.id));
ok('public', 'joining needs an account', !!(await join(anon, { p_trip: pub.id })).error);
const live = []; const ch = ava.channel('j1').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trip_participants', filter: `trip_id=eq.${pub.id}` }, (p) => live.push(p.new.user_id)); await new Promise((r) => ch.subscribe((s) => s === 'SUBSCRIBED' && r())); await sleep(1500);
const j = await Promise.all([join(eve, { p_trip: pub.id }), join(eve, { p_trip: pub.id }), join(eve, { p_trip: pub.id })]);
ok('public', 'joins at once, no follow, no invitation, no approval; pressing three times joins once', j.every((x) => x.data === pub.id) && psql(`select count(*) from trip_participants where trip_id='${pub.id}' and user_id='${id('eve')}'`) === '1', j.map((x) => x.error?.message));
ok('live', 'the organiser sees them arrive without refreshing', !!(await until(() => live.includes(id('eve')), 8000)));
ok('role', 'they are going, not running it', (await people(eve, pub.id)).find((p) => p.user_id === id('eve'))?.role === 'viewer' && !!(await eve.rpc('set_trip_public', { p_trip: pub.id, p_public: false })).error && !!(await eve.rpc('outing_invite', { p_trip: pub.id })).error
  && ((await eve.from('collaborative_trips').update({ title: 'mine' }).eq('id', pub.id).select()).data ?? []).length === 0 && ((await eve.from('trip_participants').update({ role: 'owner' }).eq('user_id', id('eve')).select()).data ?? []).length === 0);
ok('chat', 'they read what was said since it opened, not the private planning before', (await chat(eve, pub.id)).join() === 'welcome all', await chat(eve, pub.id));
ok('chat', 'both can talk', !(await say(eve, pub.id, 'hello from eve')).error && (await chat(ava, pub.id)).includes('hello from eve'));
let n = (await ava.from('notifications').select('type, payload')).data; ok('notify', 'the organiser hears that someone joined, and about the message', n.filter((x) => x.type === 'trip_joined').length === 1 && n.filter((x) => x.type === 'trip_message').length === 1, n.map((x) => x.type));
await join(dan, { p_trip: pub.id }); await say(eve, pub.id, 'second'); n = (await ava.from('notifications').select('type, payload, body')).data;
ok('notify', 'more people and messages refresh the same two rows', n.filter((x) => x.type === 'trip_joined').length === 1 && n.find((x) => x.type === 'trip_joined').payload.others === 1 && n.filter((x) => x.type === 'trip_message').length === 1 && /second/.test(n.find((x) => x.type === 'trip_message').body));
ok('follow', 'they can follow each other straight away', !(await eve.from('follows').insert({ follower_id: id('eve'), following_id: id('ava') })).error && !(await eve.from('follows').insert({ follower_id: id('eve'), following_id: id('dan') })).error); psql(`delete from follows where follower_id='${id('eve')}'`);

// ---- calls in it
let r = await eve.rpc('start_call', { p_kind: 'outing', p_target: pub.id, p_video: false }); const call = r.data?.callId;
ok('call', 'anyone who joined can start the call', !!call && r.data.quiet === true, r.error?.message); ok('call', 'a stranger starting one rings nobody', psql(`select count(*) from call_participants where call_id='${call}' and state='invited'`) === '0');
ok('call', 'everyone on the outing sees it and can join', (await dan.from('calls').select('id')).data.length === 1 && !(await dan.rpc('join_call', { p_call: call })).error);
ok('call', 'someone only looking sees and gets nothing', (await cleo.from('calls').select('id')).data.length === 0 && !!(await cleo.rpc('join_call', { p_call: call })).error && (await cleo.rpc('call_token_gate', { p_call: call, p_kind: 'token' })).data === 'not_allowed');
await join(cleo, { p_trip: pub.id }); ok('call', 'joining the outing while it is on lets them in at once', (await cleo.from('calls').select('id')).data.length === 1 && !(await cleo.rpc('join_call', { p_call: call })).error && (await cleo.rpc('call_token_gate', { p_call: call, p_kind: 'token' })).data === 'ok');
ok('call', 'no video', (await ava.rpc('start_call', { p_kind: 'outing', p_target: (await make(ava, 'V')).id, p_video: true })).error?.message === 'CALLS_OFF');
// removal
const seen = []; const ch2 = cleo.channel('j2').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'call_participants' }, (p) => seen.push(p.new)); await new Promise((x) => ch2.subscribe((s) => s === 'SUBSCRIBED' && x())); await sleep(1500);
await ava.from('trip_participants').delete().eq('trip_id', pub.id).eq('user_id', id('cleo'));
ok('removed', 'out of the call in the same moment, no new token', psql(`select state from call_participants where call_id='${call}' and user_id='${id('cleo')}'`) === 'removed' && (await cleo.rpc('call_token_gate', { p_call: call, p_kind: 'token' })).data === 'not_allowed');
ok('removed', 'and their screen is told', !!(await until(() => seen.some((x) => x.user_id === id('cleo') && x.state === 'removed'), 8000)));
ok('removed', 'chat, people and joining again are closed to them', (await chat(cleo, pub.id)).length === 0 && !!(await say(cleo, pub.id, 'x')).error && (await join(cleo, { p_trip: pub.id })).error?.message === 'JOIN_GONE' && (await card(cleo, { p_trip: pub.id })).state === 'gone');
ok('removed', 'nothing about it stays in their notifications', (await cleo.from('notifications').select('id').eq('type', 'trip_message')).data.length === 0);
ok('removed', 'only the organiser can bring them back', !(await ava.rpc('add_trip_participant', { p_trip: pub.id, p_user: id('cleo'), p_role: 'viewer' })).error && (await people(cleo, pub.id)).length > 0);
await cleo.from('trip_participants').delete().eq('trip_id', pub.id).eq('user_id', id('cleo')); ok('leaving', 'leaving by yourself, you can come back', !(await join(cleo, { p_trip: pub.id })).error);
// block during a call
await eve.rpc('block_user', { p_user: id('dan') }); ok('block', 'blocking someone in the call separates them at once', psql(`select count(*) from call_participants where call_id='${call}' and state='joined' and user_id in ('${id('eve')}','${id('dan')}')`) === '1'); await eve.rpc('unblock_user', { p_user: id('dan') });
await ava.rpc('set_trip_status', { p_trip: pub.id, p_status: 'cancelled' }); ok('finished', 'cancelling the outing ends its call', psql(`select status||end_reason from calls where id='${call}'`) === 'endedouting_over');
ok('finished', 'and nobody new can join', (await join(ben, { p_trip: pub.id })).error?.message === 'JOIN_OVER' && (await card(ben, { p_trip: pub.id })).state === 'cancelled'); await ava.rpc('set_trip_status', { p_trip: pub.id, p_status: 'active' });
ok('block', 'someone the organiser is blocked with finds nothing', (await card(fay, { p_trip: pub.id })).state === 'gone' && (await join(fay, { p_trip: pub.id })).error?.message === 'JOIN_GONE' && !(await fay.rpc('list_open_outings', {})).data.some((o) => o.id === pub.id));
// an organiser calling does ring
r = await ava.rpc('start_call', { p_kind: 'outing', p_target: pub.id, p_video: false }); ok('call', 'an organiser calling rings the people going', Number(psql(`select count(*) from call_participants where call_id='${r.data?.callId}' and state='invited'`)) >= 2, r.error?.message); psql('delete from calls');

// ---- a private outing and its link
const prv = await make(ava, 'Private dinner'); await say(ava, prv.id, 'secret');
ok('private', 'invisible and closed without a link', (await card(eve, { p_trip: prv.id })).state === 'gone' && (await join(eve, { p_trip: prv.id })).error?.message === 'JOIN_GONE' && (await eve.from('collaborative_trips').select('id').eq('id', prv.id)).data.length === 0 && !(await eve.rpc('list_open_outings', {})).data.some((o) => o.id === prv.id));
const inv = (await ava.rpc('outing_invite', { p_trip: prv.id })).data; const again = (await ava.rpc('outing_invite', { p_trip: prv.id })).data;
ok('link', 'random, the same until reset, good for 14 days', /^[0-9a-f]{32}$/.test(inv.token) && again.token === inv.token && Math.round((Date.parse(inv.expiresAt) - Date.now()) / 864e5) === 14);
c = await card(anon, { p_token: inv.token }); ok('link', 'signed out: name and organiser, but not the plan', c.state === 'open' && c.title === 'J:Private dinner' && c.organiser.name === 'Ava Test' && c.plan === null && c.cover === null, c);
ok('link', 'nobody can read links directly', ((await eve.from('trip_invites').select('*')).data ?? []).length === 0 && ((await ava.from('trip_invites').select('*')).data ?? []).length === 0);
ok('link', 'the wrong link opens nothing', (await card(eve, { p_token: 'f'.repeat(32) })).state === 'gone' && (await join(eve, { p_token: 'f'.repeat(32) })).error?.message === 'JOIN_GONE');
ok('link', 'opening it joins, and they read the whole chat', (await join(eve, { p_token: inv.token })).data === prv.id && (await chat(eve, prv.id)).join() === 'secret'); ok('link', 'opening it again as a member goes straight in', (await card(eve, { p_token: inv.token })).state === 'member' && (await join(eve, { p_token: inv.token })).data === prv.id);
const fresh = (await ava.rpc('outing_invite', { p_trip: prv.id, p_reset: true })).data;
ok('reset', 'after a reset the old link is dead and the new one works', (await card(ben, { p_token: inv.token })).state === 'gone' && !!(await join(ben, { p_token: inv.token })).error && (await join(ben, { p_token: fresh.token })).data === prv.id);
psql(`update trip_invites set expires_at=now()-interval '1 minute' where trip_id='${prv.id}'`); ok('expired', 'an expired link says so', (await card(dan, { p_token: fresh.token })).state === 'expired' && (await join(dan, { p_token: fresh.token })).error?.message === 'JOIN_EXPIRED');
ok('expired', 'asking for the link again makes a working one', (await join(dan, { p_token: (await ava.rpc('outing_invite', { p_trip: prv.id })).data.token })).data === prv.id);
await ava.from('trip_participants').delete().eq('trip_id', prv.id).eq('user_id', id('ben')); const tok = (await ava.rpc('outing_invite', { p_trip: prv.id })).data.token;
ok('removed', 'a removed person cannot return with a link', (await join(ben, { p_token: tok })).error?.message === 'JOIN_GONE'); ok('block', 'nor can someone who blocked the organiser', (await card(fay, { p_token: tok })).state === 'gone' && !!(await join(fay, { p_token: tok })).error);
await ava.rpc('set_trip_status', { p_trip: prv.id, p_status: 'completed' }); ok('finished', 'a finished outing takes nobody and gives out no link', (await card(cleo, { p_token: tok })).state === 'over' && !!(await join(cleo, { p_token: tok })).error && !!(await ava.rpc('outing_invite', { p_trip: prv.id })).error);
// editors
const ed = await make(ava, 'Edited'); psql(`insert into trip_participants(trip_id,user_id,role) values('${ed.id}','${id('ben')}','editor')`); const et = (await ben.rpc('outing_invite', { p_trip: ed.id })).data.token;
ok('editor', 'can invite, but not make it public or take it over', !!et && !!(await ben.rpc('set_trip_public', { p_trip: ed.id, p_public: true })).error && !!(await ben.from('collaborative_trips').update({ is_public: true }).eq('id', ed.id)).error && !!(await ben.from('collaborative_trips').update({ created_by: id('ben') }).eq('id', ed.id)).error && !(await ben.from('collaborative_trips').update({ title: 'J:Edited 2' }).eq('id', ed.id)).error);
await ava.from('trip_participants').delete().eq('trip_id', ed.id).eq('user_id', id('ben')); ok('editor', 'their link stops when they are removed', (await card(eve, { p_token: et })).state === 'gone');
// surprise
psql(`insert into follows(follower_id,following_id) values('${id('dan')}','${id('ava')}'),('${id('ava')}','${id('dan')}') on conflict do nothing`); const su = (await ava.rpc('create_surprise_outing', { p_honoree: id('dan'), p_title: 'J:Surprise', p_market: 'DZ' })).data; const s = Array.isArray(su) ? su[0] : su; const st = (await ava.rpc('outing_invite', { p_trip: s.id })).data.token;
ok('surprise', 'the link never tells the person it is for, signed in or out', (await card(dan, { p_token: st })).state === 'gone' && (await join(dan, { p_token: st })).error?.message === 'JOIN_GONE' && JSON.stringify(await card(anon, { p_token: st })) === '{"state":"signin"}'); ok('surprise', 'friends can join it', (await join(eve, { p_token: st })).data === s.id);
// past dates, abuse
const old = await make(ava, 'Old', { p_start: '2020-01-01', p_public: true }); ok('past', 'a public outing whose day has passed is not offered', (await card(eve, { p_trip: old.id })).state === 'over' && !(await eve.rpc('list_open_outings', {})).data.some((o) => o.id === old.id));
psql(`insert into trip_join_log(user_id) select '${id('ben')}' from generate_series(1,20)`); const many = await make(ava, 'Many', { p_public: true }); ok('abuse', 'joining outing after outing is stopped', (await join(ben, { p_trip: many.id })).error?.message === 'JOIN_RATE');
psql(`insert into trip_messages(trip_id,user_id,body) select '${many.id}','${id('ava')}','x' from generate_series(1,40)`); ok('abuse', 'so is flooding a chat', (await say(ava, many.id, 'more')).error?.message === 'TOO_FAST');
ok('old app', 'the old Subscribe button follows the same rules', !(await cleo.rpc('subscribe_to_trip', { p_trip: many.id })).error && (await people(cleo, many.id)).length > 0 && !!(await fay.rpc('subscribe_to_trip', { p_trip: many.id })).error);
const { error: v } = await anon.from('public_profiles').update({ full_name: 'x' }).eq('id', id('ava')); ok('profiles', "nobody can write other people's names through the public view", !!v && (await anon.from('public_profiles').select('full_name').eq('id', id('ava'))).data[0].full_name === 'Ava Test');
psql(`delete from collaborative_trips where title like 'J:%'; delete from trip_join_log; delete from notifications; update call_settings set enabled=false`);
finish('join suite');
