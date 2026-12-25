// Rolls calls then voice notes back and forward again; existing messages must survive.
import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { ok, finish, psql, psqlFile, root, id, signIn } from './lib.mjs';
const S = path.resolve(root, '../../supabase'); const mig = (n) => path.join(S, 'migrations', `${n}.sql`); const back = (n) => path.join(S, 'rollbacks', `${n}.rollback.sql`);
const C = '20261226120000_calls'; const V = '20261226110000_voice_notes';
const msgs = () => psql('select count(*) from direct_messages'); const text = () => psql("select count(*) from direct_messages where body not like '🎤%'"); const before = text();
psqlFile(back(C)); ok('calls', 'rolled back: tables, functions, setting and job gone', psql("select (to_regclass('calls') is null) and (to_regprocedure('start_call(text,uuid,boolean)') is null) and not exists(select 1 from information_schema.columns where table_name='user_settings' and column_name='allow_calls') and not exists(select 1 from cron.job where jobname='purday-sweep-calls')") === 't');
psqlFile(back(V)); ok('voice', 'rolled back: table and columns gone', psql("select (to_regclass('voice_notes') is null) and not exists(select 1 from information_schema.columns where column_name='voice_note_id' and table_schema='public')") === 't');
ok('kept', 'typed messages all still there', text() === before, `${text()} of ${before}`);
const ava = await signIn('ava'); const r = await ava.from('direct_messages').insert({ sender_id: id('ava'), recipient_id: id('dan'), body: 'after voice rollback' }); ok('kept', 'and sending still works', !r.error, r.error?.message);
psqlFile(mig(V)); psqlFile(mig(C)); ok('again', 'both apply again', psql("select to_regclass('calls') is not null and to_regclass('voice_notes') is not null") === 't' && msgs() > '0');
ok('safe', 'calls come back switched off', psql('select enabled from call_settings') === 'f');
finish('voice and calls rollback');
