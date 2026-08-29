// Runs the pure-logic suite: transpiles the modules under test to CJS (they use
// Metro-style extensionless imports that Node's ESM resolver rejects), then executes.
//
//   npm test
//
// Deliberately dependency-free — no jest, no vitest. These modules are pure functions
// with no React and no network, so a runner is all they need, and adding a framework
// to install would be more machinery than the thing it tests.
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-test-'));
const run = (args) => spawnSync(process.execPath, args, { stdio: 'inherit' });

if (run([path.join('scripts', '_build-cjs.mjs'), out]).status !== 0) process.exit(1);
const r = run([path.join('scripts', 'logic.test.mjs'), out]);
fs.rmSync(out, { recursive: true, force: true });
process.exit(r.status ?? 1);
