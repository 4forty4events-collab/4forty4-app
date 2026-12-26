// Tries possible new event sources before anyone adds them: does the site answer, may we read it,
// and does it state dated events? Reads public pages only; writes data/events/probe.json.
//   node tools/discovery/scripts/events-probe.mjs data/events/candidates.json
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanOrganiser } from '../../../lib/events/harvest.js';
import { createReader } from '../../../lib/events/reader.js';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const list = JSON.parse(fs.readFileSync(path.join(root, process.argv[2] ?? 'data/events/candidates.json'), 'utf8')); const queue = [...list]; const out = [];
const getPage = createReader({ fetch, resolve: (h) => dns.resolve4(h) });
async function worker() { for (let o = queue.shift(); o; o = queue.shift()) { const until = new Promise((_, no) => { setTimeout(() => no(Object.assign(new Error('slow'), { reason: 'out_of_time' })), 75_000).unref(); }); let r; try { r = await Promise.race([scanOrganiser({ ...o, scanUrls: o.scan ?? [] }, { getPage, maxDetails: 6 }), until]); } catch (e) { r = { items: [], failure: e.reason ?? e.message }; }
  const ok = r.items.filter((x) => !x.problems.length && !x.audience); out.push({ ...o, result: r.failure ?? `${r.items.length} dated, ${ok.length} proven`, items: r.items.map((x) => `${x.start_date} ${x.title.slice(0, 60)} [${x.problems}${x.audience ?? ''}]`) }); console.log(`${o.website}: ${out.at(-1).result}`); } }
await Promise.all(Array.from({ length: 14 }, worker)); fs.writeFileSync(path.join(root, 'data/events/probe.json'), JSON.stringify(out, null, 1)); process.exit(0);
