// Isolated test of the two prepared migrations and the Nboujiw rows, on PGlite (Postgres 17).
// Usage: node run.mjs <repo-root>
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const repo = process.argv[2];
const read = (p) => fs.readFileSync(path.join(repo, p), 'utf8');
const scaffold = fs.readFileSync(new URL('./scaffold.sql', import.meta.url), 'utf8');
const MIG_EV = read('supabase/migrations/20261225170000_event_status.sql');
const MIG_GR = process.env.MIG_GR ? fs.readFileSync(process.env.MIG_GR, 'utf8') : read('supabase/migrations/20261225180000_group_conversations.sql');
const RB_EV = read('supabase/rollbacks/20261225170000_event_status.rollback.sql');
const RB_GR = process.env.RB_GR ? fs.readFileSync(process.env.RB_GR, 'utf8') : read('supabase/rollbacks/20261225180000_group_conversations.rollback.sql');
const NB = read('supabase/tests/isolated/fixtures/nboujiw-2rows.sql');
const NB_RB = read('supabase/tests/isolated/fixtures/nboujiw-2rows.rollback.sql');

// lib/events/status.js for the frontend status checks
const babel = createRequire(path.join(repo, 'noop.js'))('@babel/core');
const { code } = babel.transformFileSync(path.join(repo, 'lib/events/status.js'), { babelrc: false, configFile: false, plugins: [createRequire(path.join(repo, 'noop.js')).resolve('@babel/plugin-transform-modules-commonjs')] });
const statusMod = { exports: {} }; new Function('module', 'exports', code)(statusMod, statusMod.exports);
const { eventStatus } = statusMod.exports;

let pass = 0, fail = 0; const results = [];
const ok = (name, cond, detail = '') => { if (cond) pass++; else fail++; results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? `  -- ${detail}` : ''}`); };

const U = Object.fromEntries(['owner', 'm1', 'm2', 'dmfriend', 'tripmate', 'stranger', 'blocker', 'm3'].map((k, i) => [k, `00000000-0000-0000-0000-00000000000${i + 1}`]));
const TRIP = '10000000-0000-0000-0000-000000000001';
const NB_VENUE = 'a525b03f-37f7-437d-927c-ebc534d3f680';

async function fresh() {
  const db = new PGlite();
  await db.exec(scaffold);
  // representative data that already exists in production-shaped tables
  for (const [k, id] of Object.entries(U)) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${k}@test.invalid`]);
    await db.query('insert into public.profiles (id, full_name) values ($1, $2)', [id, k]);
  }
  await db.exec(`
    insert into public.follows values ('${U.owner}', '${U.m1}', now()), ('${U.m2}', '${U.owner}', now()), ('${U.owner}', '${U.blocker}', now()), ('${U.m1}', '${U.m3}', now()), ('${U.stranger}', '${U.m3}', now());
    insert into public.direct_messages (sender_id, recipient_id, body) values ('${U.owner}', '${U.dmfriend}', 'hello');
    insert into public.trip_participants (trip_id, user_id, role) values ('${TRIP}', '${U.owner}', 'owner'), ('${TRIP}', '${U.tripmate}', 'editor');
    insert into public.trip_messages (trip_id, user_id, body) values ('${TRIP}', '${U.owner}', 'see you at 8');
    insert into public.venues (id, name) values ('${NB_VENUE}', 'Nboujiw'), (gen_random_uuid(), 'Opéra');
    insert into public.events (title, start_time, end_time, market) values
      ('Past concert', now() - interval '5 months', now() - interval '5 months' + interval '2 hours', 'DZ'),
      ('Upcoming show', now() + interval '3 days', now() + interval '3 days 2 hours', 'DZ'),
      ('No end time', now() + interval '1 day', null, 'DZ');
    insert into public.notifications (user_id, type, title) values ('${U.owner}', 'new_follower', 'x'), ('${U.m1}', 'trip_invite', 'y');
  `);
  return db;
}

// Run as a signed-in user under RLS (role authenticated), or anon.
async function as(db, uid, sql, params = []) {
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false);`);
  try { return { rows: (await db.query(sql, params)).rows, err: null }; }
  catch (e) { return { rows: [], err: e }; }
  finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const code_ = (r) => r.err?.code ?? null;

// ============ EVENT STATUS ============
{
  const db = await fresh();
  await db.exec(MIG_EV);
  const rows = (await db.query('select title, status, last_verified_at from public.events order by title')).rows;
  ok('events: existing rows become scheduled, never verified', rows.length === 3 && rows.every((r) => r.status === 'scheduled' && r.last_verified_at === null));
  ok('events: migration is re-runnable (if not exists)', await db.exec(MIG_EV).then(() => true, () => false));
  const bad = await db.query(`update public.events set status = 'nonsense' where title = 'Upcoming show'`).then(() => null, (e) => e.code);
  const so = await db.query(`update public.events set status = 'sold_out' where title = 'No end time' returning status`).then((r) => r.rows[0]?.status, (e) => e.message);
  ok('events: sold_out (from the source page) accepted', so === 'sold_out', so);
  await db.query(`update public.events set status = 'scheduled' where title = 'No end time'`);
  ok('events: unknown status refused by check constraint', bad === '23514', bad);
  const j = (await db.query(`select to_jsonb(e.*) j from public.events e where title = 'Upcoming show'`)).rows[0].j;
  ok('events: discover() payload (to_jsonb(e.*)) now carries status', j.status === 'scheduled' && 'last_verified_at' in j);
  const ins = await db.query(`insert into public.events (title, start_time) values ('Minimal insert', now()) returning status`).then((r) => r.rows[0].status, (e) => e.message);
  ok('events: inserts that do not mention status keep working (admin form, ingesters)', ins === 'scheduled', ins);
  await db.query(`update public.events set status = 'cancelled' where title = 'Upcoming show'`);
  const norm = (r) => ({ startTime: r.start_time, endTime: r.end_time, market: r.market, status: r.status });
  const all = (await db.query('select * from public.events')).rows;
  const st = Object.fromEntries(all.map((r) => [r.title, eventStatus(norm(r))?.id ?? null]));
  ok('events (frontend): expired shows ended', st['Past concert'] === 'ended', st['Past concert']);
  ok('events (frontend): cancelled shows cancelled', st['Upcoming show'] === 'cancelled', st['Upcoming show']);
  ok('events (frontend): upcoming with no end is upcoming, never live', st['No end time'] === 'upcoming', st['No end time']);
  const anonRead = await as(db, null, 'select status from public.events');
  ok('events: public read unchanged (anon can read, incl. status)', !anonRead.err && anonRead.rows.length === 4);
  const anonWrite = await as(db, null, `update public.events set status = 'cancelled'`);
  ok('events: anon cannot change status', anonWrite.err != null || anonWrite.rows.length === 0);
  // rollback
  await db.exec(RB_EV);
  const cols = (await db.query(`select column_name from information_schema.columns where table_name = 'events' and column_name in ('status','last_verified_at')`)).rows;
  ok('events: rollback removes both columns, rows intact', cols.length === 0 && (await db.query('select count(*)::int n from public.events')).rows[0].n === 4);
}

// ============ NBOUJIW ROWS ============
{
  const db = await fresh();
  await db.exec(NB);
  const r1 = (await db.query(`select title, category, start_time, end_time, duration_days, price, currency, is_free, city, market, source_url, source_name, venue_id, cover_image_url, length(description) dl from public.events where source_name = 'nboujiw.com' order by start_time`)).rows;
  ok('nboujiw: two bookable departures inserted (sold-out one that already left is excluded)', r1.length === 2, r1.length);
  ok('nboujiw: excluded departure (24 Dec 23:00Z) absent', !r1.some((r) => r.start_time.toISOString() === '2026-12-24T23:00:00.000Z'));
  ok('nboujiw: all linked to the Nboujiw venue', r1.every((r) => r.venue_id === NB_VENUE));
  ok('nboujiw: same source page, distinct start times', new Set(r1.map((r) => r.source_url)).size === 1 && new Set(r1.map((r) => +r.start_time)).size === 2 && r1[0].source_url === 'https://nboujiw.com/fr/events/tamanrasset-tassili-hoggar');
  ok('nboujiw: price 90000 DZD, not free', r1.every((r) => Number(r.price) === 90000 && r.currency === 'DZD' && r.is_free === false));
  ok('nboujiw: tourism, 8 days (programme Jour 1-8), city Tamanrasset not the Algiers default', r1.every((r) => r.category === 'tourism' && r.duration_days === 8 && r.city === 'Tamanrasset'), JSON.stringify(r1.map((r) => [r.duration_days, r.city])));
  ok('nboujiw: both start in the future', r1.every((r) => r.start_time > new Date()));
  ok('nboujiw: end after start for each departure', r1.every((r) => r.end_time > r.start_time));
  results.push('INFO  nboujiw rows: ' + r1.map((r) => `${r.start_time.toISOString()} -> ${r.end_time.toISOString()} (${r.duration_days}d) city=${r.city}`).join(' | '));
  await db.exec(NB);
  ok('nboujiw: re-running inserts nothing (idempotent on source_url + start_time)', (await db.query(`select count(*)::int n from public.events where source_name = 'nboujiw.com'`)).rows[0].n === 2);
  await db.exec(`insert into public.events (title, start_time, source_url, source_name) values ('Other Nboujiw-site row', now() + interval '60 days', 'https://nboujiw.com/fr/events/other', 'nboujiw.com')`);
  await db.exec(NB_RB);
  ok('nboujiw: rollback script removes exactly the two rows, leaves others (incl. same site)', (await db.query('select count(*)::int n from public.events')).rows[0].n === 4 && (await db.query(`select count(*)::int n from public.events where source_name = 'nboujiw.com'`)).rows[0].n === 1);
  // with the event-status migration applied first, the rows still insert and read as scheduled
  const db2 = await fresh(); await db2.exec(MIG_EV); await db2.exec(NB);
  ok('nboujiw: works with the event-status migration applied (status scheduled)', (await db2.query(`select count(*)::int n from public.events where source_name='nboujiw.com' and status='scheduled'`)).rows[0].n === 2);
}

// ============ GROUP CONVERSATIONS ============
{
  const db = await fresh();
  await db.exec(MIG_EV);
  await db.exec(MIG_GR);
  ok('groups: migration applies on a production-shaped schema', true);

  // block: blocker blocks owner
  await as(db, U.blocker, `insert into public.user_blocks (blocker_id, blocked_id) values ('${U.blocker}', '${U.owner}')`);

  let r = await as(db, U.owner, `select public.create_group('Saturday crew', array['${U.m1}','${U.m2}','${U.dmfriend}','${U.tripmate}']::uuid[]) id`);
  const G = r.rows[0]?.id;
  ok('create: with follow (both directions), DM and shared-outing contacts', !!G, r.err?.message);
  const mem = (await db.query(`select user_id, role from public.group_members where group_id = $1`, [G])).rows;
  ok('create: 5 members, creator is owner', mem.length === 5 && mem.find((m) => m.user_id === U.owner)?.role === 'owner');
  ok('create: each added person gets one group_added notification', (await db.query(`select count(*)::int n from public.notifications where type = 'group_added'`)).rows[0].n === 4);

  r = await as(db, U.owner, `select public.create_group('x', array['${U.m1}','${U.stranger}']::uuid[])`);
  ok('create: stranger refused (42501)', code_(r) === '42501', r.err?.message);
  ok('create: refusal leaves no half-made group', (await db.query(`select count(*)::int n from public.group_chats`)).rows[0].n === 1);
  r = await as(db, U.owner, `select public.create_group('x', array['${U.blocker}']::uuid[])`);
  ok('create: someone who blocked you refused even though you follow them', code_(r) === '42501', r.err?.message);
  r = await as(db, U.owner, `select public.create_group('x', array[]::uuid[])`);
  ok('create: empty member list refused', r.err != null);
  r = await as(db, U.owner, `select public.create_group('x', array['${U.owner}']::uuid[])`);
  ok('create: only yourself refused', r.err != null);
  r = await as(db, U.owner, `select public.create_group('self ok', array['${U.owner}','${U.m1}']::uuid[]) id`);
  ok('create: listing yourself among others is ignored, not an error', !r.err && (await db.query(`select count(*)::int n from public.group_members where group_id = $1`, [r.rows[0]?.id])).rows[0]?.n === 2, r.err?.message);
  if (r.rows[0]?.id) await db.query(`delete from public.group_chats where id = $1`, [r.rows[0].id]);
  await db.exec(`delete from public.notifications where type = 'group_added' and payload->>'name' = 'self ok'`);
  r = await as(db, null, `select public.create_group('x', array['${U.m1}']::uuid[])`);
  ok('create: anon cannot call', r.err != null);

  // non-member
  for (const t of ['group_chats', 'group_members', 'group_messages']) {
    r = await as(db, U.stranger, `select * from public.${t}`);
    ok(`non-member: reads nothing from ${t}`, !r.err && r.rows.length === 0, r.err?.message);
  }
  r = await as(db, U.stranger, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.stranger}', 'hi')`);
  ok('non-member: cannot post', r.err != null);
  r = await as(db, U.stranger, `select public.add_group_members('${G}', array['${U.stranger}']::uuid[])`);
  ok('non-member: cannot add themselves via RPC', code_(r) === '42501', r.err?.message);
  r = await as(db, U.stranger, `insert into public.group_members (group_id, user_id) values ('${G}', '${U.stranger}')`);
  ok('non-member: direct insert into group_members denied', code_(r) === '42501', r.err?.message);
  r = await as(db, U.stranger, `select public.add_group_members('${G}', array['${U.m3}']::uuid[])`);
  ok('non-member: cannot add someone THEY know (the NULL-role hole)', code_(r) === '42501', r.err?.message);
  ok('non-member: nobody was added', (await db.query(`select count(*)::int n from public.group_members where group_id = $1`, [G])).rows[0].n === 5);
  r = await as(db, U.stranger, `select public.rename_group('${G}', 'pwned')`);
  ok('non-member: cannot rename', code_(r) === '42501');
  r = await as(db, U.stranger, `select public.remove_group_member('${G}', '${U.m1}')`);
  ok('non-member: cannot remove anyone', code_(r) === '42501', r.err?.message);
  ok('non-member: m1 still a member', (await db.query(`select count(*)::int n from public.group_members where group_id = $1 and user_id = $2`, [G, U.m1])).rows[0].n === 1);
  r = await as(db, U.stranger, `select public.can_add_to_group('${U.owner}', '${U.m1}')`);
  ok('can_add_to_group is not callable by clients', r.err != null);

  // plain member
  r = await as(db, U.m1, `update public.group_members set role = 'owner' where user_id = '${U.m1}'`);
  ok('member: cannot promote self by UPDATE', r.err != null || (await db.query(`select role from public.group_members where group_id=$1 and user_id=$2`, [G, U.m1])).rows[0].role === 'member');
  r = await as(db, U.m1, `select public.add_group_members('${G}', array['${U.m3}']::uuid[])`);
  ok('member: cannot add people', code_(r) === '42501');
  r = await as(db, U.m1, `select public.remove_group_member('${G}', '${U.m2}')`);
  ok('member: cannot remove others', code_(r) === '42501');
  r = await as(db, U.m1, `select public.set_group_role('${G}', '${U.m1}', 'admin')`);
  ok('member: cannot change roles', code_(r) === '42501');
  r = await as(db, U.m1, `delete from public.group_chats where id = '${G}'`);
  ok('member: cannot delete the group', r.err != null || (await db.query(`select count(*)::int n from public.group_chats`)).rows[0].n === 1);

  // messaging + notifications
  r = await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.owner}', 'spoof')`);
  ok('send: cannot post as someone else', r.err != null);
  r = await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'first')`);
  ok('send: member can post', !r.err, r.err?.message);
  const notifs = async (type = 'group_message') => (await db.query(`select user_id, body, read_at from public.notifications where type = $1`, [type])).rows;
  let n = await notifs();
  ok('notify: every other member gets one, sender none', n.length === 4 && !n.some((x) => x.user_id === U.m1));
  await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'second')`);
  n = await notifs();
  ok('notify: second message refreshes, does not stack', n.length === 4 && n.every((x) => /second/.test(x.body)));
  r = await as(db, U.m2, `select * from public.group_messages where group_id = '${G}'`);
  ok('read: member sees the messages', r.rows.length === 2, r.rows.length);
  r = await as(db, U.m2, `update public.group_messages set body = 'edited'`);
  ok('edit: nobody can rewrite messages', r.err != null);
  r = await as(db, U.m2, `delete from public.group_messages where sender_id = '${U.m1}' returning id`);
  ok("unsend: cannot delete someone else's message", r.rows.length === 0);
  // unsend clears the preview
  r = await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'oops secret') returning id`);
  const oops = r.rows[0]?.id;
  ok('unsend: notification previews the latest message', (await notifs()).some((x) => /oops secret/.test(x.body)));
  r = await as(db, U.m1, `delete from public.group_messages where id = '${oops}' returning id`);
  ok('unsend: sender deletes own message', r.rows.length === 1, r.err?.message);
  ok('unsend: no notification still shows the unsent text', !(await notifs()).some((x) => /oops secret/.test(x.body)));
  await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'second again')`);
  r = await as(db, U.m2, `select public.mark_group_read('${G}')`);
  ok('read receipt: mark_group_read clears my group notification', !r.err && (await notifs()).find((x) => x.user_id === U.m2)?.read_at != null);

  // mute
  await as(db, U.dmfriend, `select public.set_group_muted('${G}', true)`);
  await db.exec(`delete from public.notifications where type = 'group_message'`);
  await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'third')`);
  n = await notifs();
  ok('mute: muted member gets no notification', !n.some((x) => x.user_id === U.dmfriend) && n.length === 3);

  // block inside a group
  await as(db, U.m2, `insert into public.user_blocks (blocker_id, blocked_id) values ('${U.m2}', '${U.m1}')`);
  await db.exec(`delete from public.notifications where type = 'group_message'`);
  await as(db, U.m1, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.m1}', 'fourth')`);
  r = await as(db, U.m2, `select body from public.group_messages where group_id = '${G}' and sender_id = '${U.m1}'`);
  ok("block: blocker cannot read the blocked person's group messages", !r.err && r.rows.length === 0);
  ok('block: blocker gets no notification for them', !(await notifs()).some((x) => x.user_id === U.m2));
  r = await as(db, U.m1, `select body from public.group_messages where group_id = '${G}'`);
  ok('block: blocked person still sees their own messages', r.rows.length >= 1);

  // rate limit
  await db.exec(`delete from public.group_messages`);
  let rateErr = null;
  for (let i = 0; i < 31; i++) {
    r = await as(db, U.tripmate, `insert into public.group_messages (group_id, sender_id, body) values ('${G}', '${U.tripmate}', 'msg ${i}')`);
    if (r.err) { rateErr = { i, code: r.err.code }; break; }
  }
  ok('rate limit: 31st message within a minute refused (42901)', rateErr?.i === 30 && rateErr.code === '42901', JSON.stringify(rateErr));

  // roles and ownership
  r = await as(db, U.owner, `select public.set_group_role('${G}', '${U.m1}', 'admin')`);
  ok('roles: owner makes m1 admin', !r.err);
  r = await as(db, U.m1, `select public.add_group_members('${G}', array['${U.m3}']::uuid[])`);
  ok('admin: adds someone the ADMIN knows (m1 follows m3)', !r.err, r.err?.message);
  r = await as(db, U.m1, `select public.remove_group_member('${G}', '${U.owner}')`);
  ok('admin: cannot remove the owner', code_(r) === '42501');
  await db.exec(`insert into public.notifications (user_id, type, title, payload) values ('${U.m3}', 'group_message', 'g', '{"groupId":"${G}"}')`);
  r = await as(db, U.m1, `select public.remove_group_member('${G}', '${U.m3}')`);
  ok('admin: removes a member', !r.err);
  r = await as(db, U.m3, `select * from public.group_messages where group_id = '${G}'`);
  ok('removed member: loses read access immediately', r.rows.length === 0);
  ok("removed member: that group's notifications are deleted", (await db.query(`select count(*)::int n from public.notifications where user_id = $1 and type like 'group_%'`, [U.m3])).rows[0].n === 0);
  r = await as(db, U.owner, `select public.leave_group('${G}')`);
  ok('owner leaves: allowed', !r.err);
  ok('owner leaves: the admin becomes owner', (await db.query(`select role from public.group_members where group_id=$1 and user_id=$2`, [G, U.m1])).rows[0]?.role === 'owner');
  for (const u of [U.m1, U.m2, U.dmfriend, U.tripmate]) await as(db, u, `select public.leave_group('${G}')`);
  ok('last member out: group and its messages deleted', (await db.query(`select (select count(*) from public.group_chats)::int g, (select count(*) from public.group_messages)::int m`)).rows[0].g === 0);

  // ---- ownership: deliberate transfer, and every way an owner can disappear ----
  const mkUser = async (name) => { const id = crypto.randomUUID(); await db.query('insert into auth.users (id) values ($1)', [id]); await db.query('insert into public.profiles (id, full_name) values ($1, $2)', [id, name]); return id; };
  const role = async (g, u) => (await db.query('select role from public.group_members where group_id=$1 and user_id=$2', [g, u])).rows[0]?.role ?? null;
  const owners = async (g) => (await db.query(`select count(*)::int n from public.group_members where group_id=$1 and role='owner'`, [g])).rows[0].n;
  const groupExists = async (g) => (await db.query('select count(*)::int n from public.group_chats where id=$1', [g])).rows[0].n === 1;
  const mkGroup = async (owner, members) => {
    for (const m of members) await db.query('insert into public.follows values ($1, $2, now()) on conflict do nothing', [owner, m]);
    const r = await as(db, owner, 'select public.create_group($1, $2::uuid[]) id', ['g', members]);
    if (r.err) throw r.err; return r.rows[0].id;
  };
  {
    const [o, a1, x1, x2] = [await mkUser('o'), await mkUser('a1'), await mkUser('x1'), await mkUser('x2')];
    const g = await mkGroup(o, [a1, x1, x2]);
    r = await as(db, x1, 'select public.transfer_group_ownership($1, $2)', [g, x1]);
    ok('transfer: a member cannot take ownership', code_(r) === '42501');
    r = await as(db, o, 'select public.transfer_group_ownership($1, $2)', [g, U.stranger]);
    ok('transfer: owner cannot hand to a non-member', code_(r) === '22023');
    r = await as(db, o, 'select public.transfer_group_ownership($1, $2)', [g, x1]);
    ok('transfer: owner hands to a member; old owner becomes admin; still one owner', !r.err && (await role(g, x1)) === 'owner' && (await role(g, o)) === 'admin' && (await owners(g)) === 1, r.err?.message);
    r = await as(db, o, 'select public.set_group_role($1, $2, $3)', [g, x2, 'admin']);
    ok('transfer: the former owner lost owner powers', code_(r) === '42501');
    // owner (x1) deletes their account -> admin o (longest-standing admin) owns it
    await db.query('delete from auth.users where id = $1', [x1]);
    ok('account deletion: owner gone -> longest-standing admin becomes owner', (await role(g, o)) === 'owner' && (await owners(g)) === 1);
    // creator (o) deletes account: group must survive (created_by set null), a1 or x2 owns
    await db.query('delete from auth.users where id = $1', [o]);
    ok("account deletion: the creator's deletion does not delete the group", await groupExists(g));
    // a1 and x2 joined in the same statement: the tie is broken by user id, so either may own it
    const heir = (await role(g, a1)) === 'owner' ? a1 : x2;
    ok('account deletion: a remaining member (joined first, ties by id) becomes owner', (await owners(g)) === 1 && (await role(g, heir)) === 'owner');
    await db.query('insert into public.follows values ($1, $2, now()) on conflict do nothing', [heir, U.m1]);
    r = await as(db, heir, 'select public.add_group_members($1, $2::uuid[])', [g, [U.m1]]);
    ok('account deletion: the new owner can manage the group (add)', !r.err, r.err?.message);
    // remove by admin never touches ownership
    r = await as(db, heir, 'select public.remove_group_member($1, $2)', [g, U.m1]);
    ok('removal: removing a member keeps the owner', !r.err && (await role(g, heir)) === 'owner');
    // everyone deletes their account -> group deleted, no orphan rows
    await db.query('delete from auth.users where id = any($1::uuid[])', [[a1, x2]]);
    ok('account deletion: last member gone -> group and its messages deleted', !(await groupExists(g)) && (await db.query('select count(*)::int n from public.group_members where group_id=$1', [g])).rows[0].n === 0);
  }
  {
    // owner and the only admin deleted in ONE statement: a member still ends up owner
    const [o, a1, m] = [await mkUser('o2'), await mkUser('a2'), await mkUser('m2')];
    const g = await mkGroup(o, [a1, m]);
    await as(db, o, 'select public.set_group_role($1, $2, $3)', [g, a1, 'admin']);
    await db.query('delete from auth.users where id = any($1::uuid[])', [[o, a1]]);
    ok('account deletion: owner + admin gone together -> remaining member owns it', (await role(g, m)) === 'owner' && (await owners(g)) === 1);
  }
  {
    // no group anywhere is left without an owner
    const orphans = (await db.query(`select count(*)::int n from public.group_chats c where not exists (select 1 from public.group_members m where m.group_id = c.id and m.role = 'owner')`)).rows[0].n;
    ok('invariant: every remaining group has an owner', orphans === 0, orphans);
  }

  // limit 32
  const many = [];
  for (let i = 0; i < 32; i++) {
    const id = `20000000-0000-0000-0000-${String(i).padStart(12, '0')}`;
    many.push(id);
    await db.query('insert into auth.users (id) values ($1)', [id]);
    await db.query(`insert into public.follows values ($1, $2, now())`, [U.owner, id]);
  }
  r = await as(db, U.owner, `select public.create_group('big', $1::uuid[])`, [many]);
  ok('limit: 33 people (owner + 32) refused', r.err != null);

  // realtime + untouched behaviour
  const pub = (await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).rows.map((x) => x.tablename);
  ok('realtime: group_messages published; DM and trip chat still published', pub.includes('group_messages') && pub.includes('direct_messages') && pub.includes('trip_messages'), pub.join(','));
  const dmBefore = (await db.query(`select count(*)::int n from public.notifications where type='message' and user_id=$1`, [U.dmfriend])).rows[0].n;
  r = await as(db, U.owner, `insert into public.direct_messages (sender_id, recipient_id, body) values ('${U.owner}', '${U.dmfriend}', 'still works')`);
  ok('unchanged: 1:1 messages still send and notify', !r.err && (await db.query(`select count(*)::int n from public.notifications where type='message' and user_id=$1`, [U.dmfriend])).rows[0].n === dmBefore + 1, r.err?.message);
  r = await as(db, U.tripmate, `insert into public.trip_messages (trip_id, user_id, body) values ('${TRIP}', '${U.tripmate}', 'ok')`);
  ok('unchanged: outing chat still posts for participants', !r.err, r.err?.message);
  r = await as(db, U.stranger, `select * from public.trip_messages`);
  ok('unchanged: outing chat still hidden from non-participants', r.rows.length === 0);
  ok('unchanged: existing notification types still accepted', await db.query(`insert into public.notifications (user_id, type, title) values ($1, 'birthday', 'b')`, [U.owner]).then(() => true, () => false));
  ok('notification rule: unknown types still refused', await db.query(`insert into public.notifications (user_id, type, title) values ($1, 'nonsense', 'b')`, [U.owner]).then(() => false, () => true));
  r = await as(db, null, `select * from public.group_messages`);
  ok('anon: no access to group tables', r.err != null || r.rows.length === 0);

  // rollback on a database that has group data and group notifications
  await as(db, U.owner, `select public.create_group('to roll back', array['${U.m1}']::uuid[])`);
  const rb = await db.exec(RB_GR).then(() => null, (e) => e.message);
  ok('rollback: succeeds even with group notifications present', rb === null, rb);
  const left = (await db.query(`select count(*)::int n from information_schema.tables where table_name like 'group_%'`)).rows[0].n;
  ok('rollback: group tables gone', left === 0);
  ok('rollback: 1:1 messages and old notifications intact', (await db.query(`select count(*)::int n from public.direct_messages`)).rows[0].n === 2 && (await db.query(`select count(*)::int n from public.notifications where type in ('new_follower','trip_invite','message','birthday')`)).rows[0].n >= 4);
}

console.log(results.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
