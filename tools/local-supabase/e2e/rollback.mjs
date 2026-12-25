// Row 14: the rollback script on the database the app just filled, then the app without
// groups, then the migration again (so a rollback is not a one-way door).
import path from 'node:path';
import { person, close, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, psqlFile, root, sleep, until } from './lib.mjs';
const repo = path.resolve(root, '../..'); const f = '20261225180000_group_conversations';
const kept = () => psql(`select json_build_object('dms',(select count(*) from direct_messages),'trips',(select count(*) from collaborative_trips),'trip_messages',(select count(*) from trip_messages),
 'follows',(select count(*) from follows),'other_notifications',(select count(*) from notifications where type not in ('group_message','group_added')),'profiles',(select count(*) from profiles))`);
const before = kept(); const had = psql(`select (select count(*) from group_chats)||' groups, '||(select count(*) from group_messages)||' messages, '||(select count(*) from notifications where type like 'group%')||' group notifications'`);
ok(14, 'there is group data to roll back', !/^0 groups|, 0 messages|, 0 group n/.test(had), had);
psqlFile(path.join(repo, 'supabase/rollbacks', `${f}.rollback.sql`));
ok(14, 'tables, functions, publication entry and group notifications are gone', psql(`select (select count(*) from pg_tables where schemaname='public' and tablename like 'group\\_%')||'/'||(select count(*) from pg_proc where pronamespace='public'::regnamespace and proname like '%group%' and proname not in ('create_group_trip'))||'/'||(select count(*) from pg_publication_tables where tablename='group_messages')||'/'||(select count(*) from notifications where type like 'group%')`) === '0/0/0/0');
ok(14, 'everything else is untouched', kept() === before, kept());
psql(`notify pgrst, 'reload schema'`); await sleep(2500);
const [ava, dan] = await Promise.all([person('ava', 8081, true), person('dan', 8082)]);
await Promise.all([ava.go('/messages'), dan.go('/messages')]); await Promise.all([ava.sees('Dan Test'), dan.sees('Ava Test')]); await sleep(1500);
ok(14, 'the app hides groups again', await ava.btn('New group').count() === 0 && await ava.text('Saturday').count() === 0); await ava.shot('14-after-rollback');
await ava.page.getByRole('button', { name: /^Dan Test/ }).first().click(); await dan.page.getByRole('button', { name: /^Ava Test/ }).first().click(); await sleep(3500);
const b = `after rollback ${Date.now().toString(36)}`; await ava.say(b); ok(14, '1:1 messages still arrive live', await dan.sees(b, 6000));
ok(14, 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
psqlFile(path.join(repo, 'supabase/migrations', `${f}.sql`)); psql(`notify pgrst, 'reload schema'`);
const made = await until(async () => { const r = await ava.client.rpc('create_group', { p_name: 'Again', p_members: [id('ben')] }); return r.data ?? null; }, 10000, 1000);
ok(14, 're-applying the migration works', !!made);
await close(); finish('rollback suite');
