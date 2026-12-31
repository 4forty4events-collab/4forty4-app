// Twelve programs start in the same instant and want one lock, free or dead: exactly one gets it, every time.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const lib = new URL('../tools/discovery/lib/lock.mjs', import.meta.url).href; const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'race-')); const f = path.join(dir, 'l'); const N = 12;
const code = `const {takeLock}=await import(${JSON.stringify(lib)});const t=Number(process.argv[1]);while(Date.now()<t);const g=takeLock(process.argv[2]);process.stdout.write(g?'1':'0');setTimeout(()=>{},1500);`;
for (const round of ['free', 'dead', 'dead', 'dead']) { if (round === 'dead') { fs.writeFileSync(f, '999999999'); } else fs.rmSync(f, { force: true }); const at = Date.now() + 4000;
  const got = await Promise.all(Array.from({ length: N }, () => new Promise((ok) => { let o = ''; const p = spawn(process.execPath, ['--input-type=module', '-e', code, String(at), f]); p.stdout.on('data', (d) => { o += d; }); p.on('close', () => ok(o)); }))); assert.equal(got.filter((x) => x === '1').length, 1, `${round}: ${got.join('')}`); assert.equal(got.filter((x) => x === '0').length, N - 1); }
console.log('lock: 4 races of 12, one winner each');
