// Run from a folder with @electric-sql/pglite installed: node supabase/tests/birthdays_surprise.pglite.mjs
// In memory: the real definitions, then the birthday + surprise migration. Never touches production.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const M = 'C:/Users/ELITE COMPUTER/4forty4/supabase/migrations/'; const rd = (f) => fs.readFileSync(M + f, 'utf8');
const MIG = fs.readFileSync(new URL('../migrations/20261222130000_birthdays_and_surprise_outings.sql', import.meta.url), 'utf8');
const INVITE = process.env.INVITE_MIG; // optional: path to the pending invite-rule migration, to test both together
const coord = rd('20260703230000_coordination_engine.sql'), pub = rd('20260703260000_public_trips.sql'), saf = rd('20260829120000_safety_visibility.sql'), inv = rd('20261215120000_trip_invite_notifications.sql');
const fn = (s, n) => { const i = s.indexOf(`create or replace function public.${n}(`); if (i < 0) throw Error('no ' + n); const m = /\$\$;/g; m.lastIndex = i; return s.slice(i, m.exec(s).index + 3); };
const tb = (s, n) => { const i = s.indexOf(`create table if not exists public.${n} (`); return s.slice(i, s.indexOf('\n);', i) + 3); };
const db = new PGlite(); const x = (q) => db.exec(q);
await x(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated;
create table public.venues(id uuid primary key); create table public.events(id uuid primary key);
create table public.public_profiles(id uuid, full_name text, avatar_url text);
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,body text,route text,payload jsonb,market text,read_at timestamptz);
create table public.user_settings(user_id uuid, notify_outings boolean); create table public.user_blocks(blocker_id uuid, blocked_id uuid);
create table public.follows(follower_id uuid, following_id uuid, primary key(follower_id,following_id));`);
for (const t of ['collaborative_trips', 'trip_participants', 'trip_items']) await x(tb(coord, t));
await x(`alter table public.collaborative_trips add column is_public boolean not null default false;
create table public.posts(id uuid primary key default gen_random_uuid(), user_id uuid, trip_id uuid, trip_item_id uuid, body text);`);
for (const f of ['is_trip_participant', 'trip_role', 'is_trip_editor', 'create_group_trip', 'add_trip_participant']) await x(fn(coord, f));
await x(fn(saf, 'is_blocked'));
const s0 = inv.indexOf('create or replace function'); const e = inv.indexOf(';', inv.indexOf('after insert on public.trip_participants')); const e2 = inv.indexOf(';', e - 1); await x(inv.slice(s0, e2 + 1));
await x(`alter table public.trip_participants enable row level security; create policy r on public.trip_participants for select using (public.is_trip_participant(trip_id));
alter table public.collaborative_trips enable row level security;
create policy tr on public.collaborative_trips for select using (public.is_trip_participant(id) or is_public);
create policy tu on public.collaborative_trips for update using (public.is_trip_editor(id)) with check (public.is_trip_editor(id));
alter table public.notifications enable row level security; create policy nr on public.notifications for select using (user_id = auth.uid());
grant usage on schema public to authenticated; grant select,insert,update,delete on all tables in schema public to authenticated;`);
if (INVITE) await x(fs.readFileSync(INVITE, 'utf8'));
await x(MIG);
await x(MIG); // re-runnable

const id = (n) => `00000000-0000-0000-0000-0000000000${n}`;
const [A, L, F, S, B, E] = ['01', '02', '03', '04', '05', '06'].map(id); // A organiser, L honoree (Lina), F friend, S stranger, B blocked, E editor
const names = { [A]: 'Amel', [L]: 'Lina', [F]: 'Farid', [S]: 'Sami', [B]: 'Bilal', [E]: 'Eya' };
for (const [u, n] of Object.entries(names)) await x(`insert into auth.users values('${u}'); insert into public.public_profiles values('${u}','${n}',null);`);
const mutual = (a, b) => `insert into public.follows values('${a}','${b}'),('${b}','${a}') on conflict do nothing;`;
await x(mutual(A, L) + mutual(A, F) + mutual(L, F) + mutual(A, B) + mutual(A, E) + mutual(L, E) + `insert into public.follows values('${S}','${A}'),('${S}','${L}');`);
await x(`insert into public.user_blocks values('${L}','${B}')`);

let p = 0, f = 0; const ok = (n, c, d = '') => { c ? p++ : f++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : d); };
const as = async (u, q) => { await x(`select set_config('t.uid','${u ?? ''}',false)`); if (u) await x('set role authenticated'); try { const r = await db.query(q); return { rows: r.rows }; } catch (er) { return { err: er.message, code: er.code }; } finally { await x('reset role'); } };
const cnt = async (q) => Number((await db.query(q)).rows[0].n);
const today = (await db.query('select current_date::text d')).rows[0].d;
const md = (offset) => db.query(`select extract(month from current_date + ${offset})::int m, extract(day from current_date + ${offset})::int d`).then((r) => r.rows[0]);

console.log('-- birthdays: private by default');
const t5 = await md(5); const t0 = await md(0);
let r = await as(L, `insert into birthdays(user_id, month, day) values('${L}', ${t5.m}, ${t5.d})`); ok('own birthday saved', !r.err, r.err);
ok('no year column exists', (await cnt(`select count(*) n from information_schema.columns where table_name='birthdays' and column_name ilike '%year%'`)) === 0);
r = await as(A, `select * from upcoming_friend_birthdays('${today}', 14)`); ok('default nobody: a friend sees nothing', r.rows.length === 0, JSON.stringify(r));
r = await as(A, `select * from birthdays`); ok('table is unreadable to others', r.rows.length === 0, JSON.stringify(r));
r = await as(A, `insert into birthdays(user_id, month, day) values('${L}', 1, 1)`); ok('cannot write someone else\'s birthday', !!r.err);
r = await as(L, `update birthdays set month = 2, day = 30 where user_id='${L}'`); ok('impossible date refused', !!r.err);
r = await as(L, `update birthdays set month = null where user_id='${L}'`); ok('half a date refused', !!r.err);
await as(L, `update birthdays set share_with = 'friends' where user_id='${L}'`);
r = await as(A, `select * from upcoming_friend_birthdays('${today}', 14)`); ok('shared: a friend sees it, in 5 days', r.rows.length === 1 && r.rows[0].days_until === 5 && r.rows[0].full_name === 'Lina', JSON.stringify(r));
ok('…with day and month only', r.rows[0] && !('year' in r.rows[0]) && Object.keys(r.rows[0]).join(',') === 'user_id,full_name,avatar_url,month,day,on_date,days_until', JSON.stringify(r.rows[0]));
r = await as(A, `select * from upcoming_friend_birthdays('${today}', 3)`); ok('outside the window: not listed', r.rows.length === 0);
r = await as(S, `select * from upcoming_friend_birthdays('${today}', 31)`); ok('a one-way follower sees nothing', r.rows.length === 0);
r = await as(B, `select * from upcoming_friend_birthdays('${today}', 31)`); ok('blocked (Lina blocked them) sees nothing', r.rows.length === 0);
r = await as(null, `select * from upcoming_friend_birthdays('${today}', 31)`); ok('signed out sees nothing', !r.rows?.length);
r = await as(A, `select * from upcoming_friend_birthdays('2020-01-01', 31)`); ok('cannot probe other dates', !!r.err);
r = await as(A, `select * from upcoming_friend_birthdays('${today}', 400)`); ok('window capped at 31 days', !r.err);
await x(`insert into birthdays(user_id, remind) values('${F}', false)`);
r = await as(F, `select * from upcoming_friend_birthdays('${today}', 14)`); ok('reminders off: nothing listed', r.rows.length === 0);

console.log('-- reminders: once, on the day');
await as(L, `update birthdays set month = ${t0.m}, day = ${t0.d} where user_id='${L}'`);
r = await as(A, `select claim_birthday_reminders('${today}') n`); ok('one reminder on the day', Number(r.rows[0].n) === 1, JSON.stringify(r));
r = await as(A, `select claim_birthday_reminders('${today}') n`); ok('opening again: no duplicate', Number(r.rows[0].n) === 0);
ok('reminder names the friend, no date', (await cnt(`select count(*) n from notifications where user_id='${A}' and type='birthday' and title='Today is Lina''s birthday' and payload->>'actorId'='${L}'`)) === 1);
r = await as(F, `select claim_birthday_reminders('${today}') n`); ok('friend with reminders off gets none', Number(r.rows[0].n) === 0);
ok('the birthday person gets nothing about themselves', (await cnt(`select count(*) n from notifications where user_id='${L}'`)) === 0);
r = await as(S, `select claim_birthday_reminders('${today}') n`); ok('one-way follower gets none', Number(r.rows[0].n) === 0);

console.log('-- surprise outings');
r = await as(S, `select (create_surprise_outing('${L}', 'For Lina', current_date + 5, 'DZ')).id`); ok('a non-friend cannot plan a surprise for someone', r.code === '42501');
r = await as(A, `select (create_surprise_outing('${A}', 'For me', null, 'DZ')).id`); ok('not for yourself', !!r.err);
r = await as(A, `select (create_surprise_outing('${L}', 'Lina turns 30', current_date + 5, 'DZ')).id`); ok('friend creates a surprise', !r.err, r.err);
const T = r.rows[0].id;
ok('organiser is the owner', (await cnt(`select count(*) n from trip_participants where trip_id='${T}' and user_id='${A}' and role='owner'`)) === 1);
r = await as(L, `select * from collaborative_trips where id='${T}'`); ok('the honoree cannot read it', r.rows.length === 0);
r = await as(A, `select add_trip_participant('${T}','${F}','editor')`); ok('a mutual friend can be invited', !r.err, r.err);
ok('…and is told', (await cnt(`select count(*) n from notifications where user_id='${F}' and type='trip_invite'`)) === 1);
r = await as(A, `select add_trip_participant('${T}','${L}','viewer')`); ok('the honoree cannot be invited', r.code === '42501', JSON.stringify(r));
r = await as(F, `select add_trip_participant('${T}','${L}','viewer')`); ok('…not by an editor either', !!r.err);
r = await as(A, `insert into trip_participants(trip_id,user_id,role) values('${T}','${L}','viewer')`); ok('…nor by a direct insert', !!r.err);
await x(`select set_config('t.uid','',false)`);
r = await db.query(`insert into trip_participants(trip_id,user_id,role) values('${T}','${L}','viewer')`).catch((er) => ({ err: er.message })); ok('…nor by server-side maintenance', !!r.err);
ok('the honoree has had no notification of any kind', (await cnt(`select count(*) n from notifications where user_id='${L}'`)) === 0);
r = await as(F, `update collaborative_trips set is_public = true where id='${T}'`); ok('cannot be made public', !!r.err);
r = await as(A, `update collaborative_trips set is_public = true where id='${T}'`); ok('…not even by the owner', !!r.err);
r = await as(F, `update collaborative_trips set is_surprise = false where id='${T}'`); ok('an editor cannot end the surprise', r.code === '42501', JSON.stringify(r));
r = await as(A, `update collaborative_trips set honoree_id='${F}' where id='${T}'`); ok('who it is for cannot be changed', !!r.err);
r = await as(A, `update collaborative_trips set title='Lina 30 (shh)' where id='${T}'`); ok('ordinary edits still work', !r.err, r.err);
await x(`insert into public.venues values('${id('91')}'); insert into public.trip_items(id, trip_id, venue_id, sort_order) values('${id('90')}', '${T}', '${id('91')}', 0)`);
const item = (await db.query(`select id from trip_items where trip_id='${T}' limit 1`)).rows[0]?.id;
r = await as(F, `insert into posts(user_id, trip_id, body) values('${F}', '${T}', 'cant wait')`); ok('no day post from a surprise (by outing)', !!r.err);
if (item) { r = await as(F, `insert into posts(user_id, trip_item_id, body) values('${F}', '${item}', 'cant wait')`); ok('no day post from a surprise (by stop)', !!r.err); }
r = await as(A, `select reveal_surprise('${T}')`); ok('an editor... (owner) reveals', !r.err, r.err);
ok('the honoree is now on it', (await cnt(`select count(*) n from trip_participants where trip_id='${T}' and user_id='${L}'`)) === 1);
ok('…and gets exactly one invitation, only now', (await cnt(`select count(*) n from notifications where user_id='${L}' and type='trip_invite'`)) === 1);
r = await as(L, `select * from collaborative_trips where id='${T}'`); ok('the honoree can now read it', r.rows.length === 1);
r = await as(A, `select reveal_surprise('${T}')`); ok('revealing twice is harmless', !r.err && (await cnt(`select count(*) n from notifications where user_id='${L}' and type='trip_invite'`)) === 1);
r = await as(A, `update collaborative_trips set is_surprise = true where id='${T}'`); ok('cannot turn back into a surprise', !!r.err);
r = await as(F, `select reveal_surprise('${T}')`); ok('non-owner reveal refused', !!r.err);
// Honoree deletes their account: the surprise ends rather than blocking the deletion.
const T2 = (await as(A, `select (create_surprise_outing('${E}', 'Eya', null, 'DZ')).id`)).rows[0].id;
await x(`set session_replication_role = default; delete from follows where follower_id='${E}' or following_id='${E}'; delete from auth.users where id='${E}'`).catch(async (er) => { ok('account deletion with a pending surprise', false, er.message); });
ok('honoree account deletion ends the surprise', (await cnt(`select count(*) n from collaborative_trips where id='${T2}' and honoree_id is null and not is_surprise`)) === 1);
console.log('-- open celebrations');
const before = await cnt(`select count(*) n from notifications where user_id='${F}' and type='trip_invite'`);
r = await as(L, `select (create_celebration_outing('${F}', 'Farid''s birthday', current_date + 2, 'DZ')).id`); ok('a friend opens a celebration', !r.err, r.err);
const C1 = r.rows?.[0]?.id;
ok('the person it is for is on it from the start, as viewer', (await cnt(`select count(*) n from trip_participants where trip_id='${C1}' and user_id='${F}' and role='viewer'`)) === 1);
ok('…and gets exactly one ordinary invitation', (await cnt(`select count(*) n from notifications where user_id='${F}' and type='trip_invite'`)) === before + 1);
r = await as(F, `select * from collaborative_trips where id='${C1}' and not is_surprise and occasion='birthday'`); ok('…and can read it', r.rows.length === 1);
r = await as(S, `select (create_celebration_outing('${A}', 'x', null, 'DZ')).id`); ok('a one-way follower cannot open one', r.code === '42501', JSON.stringify(r));
r = await as(L, `select (create_celebration_outing('${B}', 'x', null, 'DZ')).id`); ok('blocked people are never friends', !!r.err);
r = await as(L, `select (create_celebration_outing('${L}', 'x', null, 'DZ')).id`); ok('not for yourself', !!r.err);
r = await as(L, `update collaborative_trips set is_public = true where id='${C1}'`); ok('an open celebration can be shared publicly', !r.err, r.err);
r = await as(L, `update collaborative_trips set is_surprise = true where id='${C1}'`); ok('…but cannot become a surprise later', !!r.err);

// Ordinary outings are untouched.
r = await as(A, `select (create_group_trip('Plain','DZ')).id`); const P = r.rows[0].id;
r = await as(A, `update collaborative_trips set is_public = true where id='${P}'`); ok('ordinary outings can still go public', !r.err, r.err);
r = await as(A, `select add_trip_participant('${P}','${L}','viewer')`); ok('ordinary invites unchanged', !r.err, r.err);

console.log(`\n${p} passed, ${f} failed${INVITE ? ' (with the invite-rule migration)' : ''}`);
process.exit(f ? 1 : 0);
