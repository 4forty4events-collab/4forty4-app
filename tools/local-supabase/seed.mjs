// Synthetic accounts for the LOCAL stack only (refuses any non-local URL). Passwords are
// random and kept in .accounts.json (git-ignored); nothing here is a real person.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const status = JSON.parse(execFileSync('npx', ['--yes', 'supabase', 'status', '-o', 'json'], { cwd: here, shell: true, stdio: ['ignore', 'pipe', 'ignore'],
  env: { ...process.env, SUPABASE_ACCESS_TOKEN: 'sbp_' + '0'.repeat(40) } }).toString());
const API = status.API_URL; const SERVICE = status.SERVICE_ROLE_KEY; const ANON = status.ANON_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API)) throw new Error(`refusing: ${API} is not local`);

const NAMES = ['ava', 'ben', 'cleo', 'dan', 'eve', 'fay'];
const accFile = path.join(here, '.accounts.json');
const accounts = fs.existsSync(accFile) ? JSON.parse(fs.readFileSync(accFile, 'utf8')) : {};
for (const n of NAMES) {
  // a suite that deletes somebody on purpose may have been stopped before writing it down: ask the server
  if (accounts[n]?.id && (await fetch(`${API}/auth/v1/admin/users/${accounts[n].id}`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } })).ok) continue;
  const email = `${n}@purday.test`; const password = crypto.randomBytes(18).toString('base64url');
  const r = await fetch(`${API}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { full_name: n[0].toUpperCase() + n.slice(1) + ' Test' } }) });
  const j = await r.json(); if (!r.ok) throw new Error(`${n}: ${JSON.stringify(j)}`);
  accounts[n] = { id: j.id, email, password };
}
fs.writeFileSync(accFile, JSON.stringify(accounts, null, 1));

// Relationships that decide who may add whom:
//   ava follows ben, cleo follows ava (other direction), ava and dan share a 1:1 thread,
//   eve knows nobody (the stranger), fay follows ava and then blocks her.
const id = (n) => accounts[n].id;
// Seeded with triggers off (this transaction only): these rows stand for relationships that
// already exist, and a cold first DM would otherwise need earned explorer status.
const sql = `
begin; set local session_replication_role = replica;
update public.profiles p set full_name = u.raw_user_meta_data->>'full_name', market = 'DZ' from auth.users u where u.id = p.id and u.email like '%@purday.test';
insert into public.follows (follower_id, following_id) values ('${id('ava')}','${id('ben')}'), ('${id('cleo')}','${id('ava')}'), ('${id('fay')}','${id('ava')}'), ('${id('ben')}','${id('cleo')}') on conflict do nothing;
insert into public.direct_messages (sender_id, recipient_id, body) select '${id('ava')}','${id('dan')}','seed: hello dan' where not exists (select 1 from public.direct_messages where sender_id='${id('ava')}' and recipient_id='${id('dan')}');
-- An earlier suite may have introduced eve to people: make her a stranger again.
delete from public.trip_participants where user_id = '${id('eve')}'; delete from public.follows where '${id('eve')}' in (follower_id, following_id); delete from public.direct_messages where '${id('eve')}' in (sender_id, recipient_id); delete from public.message_requests where '${id('eve')}' in (sender_id, recipient_id);
insert into public.user_blocks (blocker_id, blocked_id) values ('${id('fay')}','${id('ava')}') on conflict do nothing;
commit;
`;
execFileSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], { input: sql });
fs.writeFileSync(path.join(here, '.env.local'), `LOCAL_API_URL=${API}\nLOCAL_ANON_KEY=${ANON}\n`);
console.log(`seeded ${NAMES.length} synthetic accounts at ${API}: ${NAMES.join(', ')} (@purday.test)`);
