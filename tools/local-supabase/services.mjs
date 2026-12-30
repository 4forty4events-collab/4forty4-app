// Runs what the bare local stack leaves out, on this machine only: the private-bucket
// stand-in and the real edge functions under Deno.   node tools/local-supabase/services.mjs
import { spawn, execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as s3 from './e2e/s3.mjs';
const root = path.dirname(fileURLToPath(import.meta.url)); const fns = path.resolve(root, '../../supabase/functions');
const env = Object.fromEntries(execSync('npx --yes supabase status -o env', { cwd: root, env: { ...process.env, SUPABASE_ACCESS_TOKEN: `sbp_${'0'.repeat(40)}` }, stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; }));
if (!/^http:\/\/127\.0\.0\.1/.test(env.API_URL)) throw new Error('refusing: not local');
const only = process.env.ONLY; // ONLY=chat-photo adds one function beside a set that is already running
if (!only) await s3.serve(9100);
const deno = process.env.DENO ?? path.join(process.env.USERPROFILE ?? process.env.HOME, '.deno/bin/deno');
export const PORTS = { 'voice-note': 9101, 'call-token': 9102, 'harvest-events': 9103, 'chat-photo': 9104, 'radar-scan': 9105 };
const local = {
  SUPABASE_URL: env.API_URL, SUPABASE_ANON_KEY: env.ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
  R2_BUCKET_NAME: 'public-photos', R2_PRIVATE_BUCKET_NAME: 'voice-private', R2_ACCESS_KEY_ID: s3.KEY, R2_SECRET_ACCESS_KEY: s3.SECRET, VOICE_S3_ENDPOINT: 'http://127.0.0.1:9100',
  SCHEDULER_SECRET: 'local-scheduler-secret',
  HARVEST_LOCAL_HOST: '127.0.0.1:9110', // the harvest suite's own test site
  POSTS_LOCAL_URL: 'http://127.0.0.1:9111', APIFY_API_TOKEN: 'local', // the agency suite's stand-in posts service
  LIVEKIT_URL: 'ws://127.0.0.1:7880', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'local-secret-at-least-32-characters-long',
};
import fs from 'node:fs';
for (const [name, port] of Object.entries(PORTS)) {
  if ((only && name !== only) || !fs.existsSync(path.join(fns, name, 'index.ts'))) continue;
  // Only these variables: nothing from the project's own .env can reach a function here.
  const p = spawn(deno, ['run', '--allow-net', '--allow-env', '--node-modules-dir=none', '--no-lock', 'index.ts'], { cwd: path.join(fns, name), env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, ...local, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}` }, stdio: 'inherit' });
  p.on('exit', (c) => console.log(`${name} exited ${c}`));
}
console.log('services up');
