// What the engine understood of each scenario, for reading by eye:
//   node tools/scenarios/look.mjs [from] [to] [file]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
const [from = 0, to = 1e9] = process.argv.slice(2, 4).map(Number); const file = process.argv[4] ?? 'tools/scenarios/collected.json';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-look-')); if (spawnSync(process.execPath, ['scripts/_build-cjs.mjs', out], { stdio: 'ignore' }).status) process.exit(1);
const U = createRequire(path.join(out, 'x.js'))(path.join(out, 'lib/search/understand.js')); const now = new Date(2026, 11, 28, 18, 30);
JSON.parse(fs.readFileSync(file, 'utf8')).forEach((s, i) => { if (i < from || i >= to) return; const u = U.understand(s.text, { now }); const o = {}; for (const [k, v] of Object.entries(u)) if (v != null && v !== false && !(Array.isArray(v) && !v.length) && !['words', 'one', 'part', 'day', 'concepts', 'steps'].includes(k)) o[k] = v; console.log(`${i}${U.isWish(u) ? '' : ' NOT A WISH'} ${s.text.slice(0, 90)}\n    ${JSON.stringify(o).replace(/"/g, '')}`); });
