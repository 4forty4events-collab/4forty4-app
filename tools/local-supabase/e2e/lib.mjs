// Shared by the end-to-end suites. Local stack only: every client is built from
// ../.env.local and refuses any other host; SQL runs inside the local container.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(fs.readFileSync(path.join(root, '.env.local'), 'utf8').trim().split('\n').map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim()]; }));
export const API = env.LOCAL_API_URL; export const ANON = env.LOCAL_ANON_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API)) throw new Error(`refusing: ${API} is not local`);
export const accounts = JSON.parse(fs.readFileSync(path.join(root, '.accounts.json'), 'utf8'));
export const id = (n) => accounts[n].id;
export const evidence = path.join(root, '.evidence'); fs.mkdirSync(evidence, { recursive: true });

export const psql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], { input: q }).toString().trim();
export const psqlFile = (f) => psql(fs.readFileSync(f, 'utf8'));
export const newClient = () => createClient(API, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
export async function signIn(n) {
  const c = newClient();
  const { data, error } = await c.auth.signInWithPassword({ email: accounts[n].email, password: accounts[n].password });
  if (error) throw new Error(`sign in ${n}: ${error.message}`);
  await c.realtime.setAuth(data.session.access_token);
  return Object.assign(c, { who: n, session: data.session });
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 8000, step = 100) {
  const t = Date.now(); let v;
  while (Date.now() - t < ms) { v = await fn(); if (v) return v; await sleep(step); }
  return v;
}
let pass = 0; const failed = [];
export function ok(row, name, cond, seen) {
  if (cond) pass += 1; else failed.push(`[${row}] ${name}`);
  console.log(`${cond ? 'PASS' : 'FAIL'} [${row}] ${name}${seen === undefined ? '' : `  -> ${typeof seen === 'string' ? seen : JSON.stringify(seen)}`}`);
}
export function finish(label) {
  console.log(`\n${label}: ${pass} passed, ${failed.length} failed${failed.length ? `\n  ${failed.join('\n  ')}` : ''}`);
  process.exit(failed.length ? 1 : 0);
}
