// A place's own name typed in the search must still be looked up as a name: how many of the catalogue's real
// names are read as a wish instead?   node tools/scenarios/names.mjs [--list]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { catalogue } from './catalogue.mjs';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-names-')); if (spawnSync(process.execPath, ['scripts/_build-cjs.mjs', out], { stdio: 'ignore' }).status) process.exit(1);
const { understand, isWish } = createRequire(path.join(out, 'x.js'))(path.join(out, 'lib/search/understand.js')); const now = new Date('2026-12-28T18:30:00'); const { venues } = await catalogue();
const read = venues.filter((v) => isWish(understand(v.name, { now }))); console.log(`${read.length} of ${venues.length} real names are read as a wish`); if (process.argv.includes('--list')) console.log(read.map((v) => v.name).join('\n'));
