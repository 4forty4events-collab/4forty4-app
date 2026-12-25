// Runs the pure-logic suite: transpiles the modules under test to CJS (they use
// Metro-style extensionless imports that Node's ESM resolver rejects), then executes.
//
//   npm test
//
// Deliberately dependency-free — no jest, no vitest. These modules are pure functions
// with no React and no network, so a runner is all they need, and adding a framework
// to install would be more machinery than the thing it tests.
import { spawn, spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-test-'));
const run = (args) => spawnSync(process.execPath, args, { stdio: 'inherit' });

if (run([path.join('scripts', '_build-cjs.mjs'), out]).status !== 0) process.exit(1);
// Every scripts/*.test.mjs is a self-contained suite against the same CJS build.
const suites = fs.readdirSync('scripts').filter((f) => f.endsWith('.test.mjs')).sort();
// Suites are independent, so four run at a time; output is printed whole, in order.
let failed = 0;
const one = (s) => new Promise((res) => {
  const p = spawn(process.execPath, [path.join('scripts', s), out]); let text = '';
  p.stdout.on('data', (d) => { text += d; }); p.stderr.on('data', (d) => { text += d; });
  p.on('close', (code) => { if (code !== 0) failed += 1; res(`\n== ${s}\n${text}`); });
});
const queue = [...suites]; const results = {};
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const s = queue.shift(); results[s] = await one(s); } }));
for (const s of suites) process.stdout.write(results[s]);
fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${suites.length - failed}/${suites.length} suites passed`);
process.exit(failed ? 1 : 0);
