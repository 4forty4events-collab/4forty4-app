// Runs the app's own event finder (lib/events) over every known organiser, from this machine.
// Reads public pages only; writes local files only; talks to no database.
//
//   node tools/discovery/scripts/events-scan.mjs [--only=text] [--limit=n] [--due] [--failed] [--parallel=8]
//     reads   config/organisers.json, data/events/organisers.json (agencies with a site),
//             data/events/venue-sites.json (optional: [{ name, website, city }])
//     writes  data/events/scan-state.json   per organiser: result, failures in a row, next check
//             data/events/finds.json        every find with its evidence, confidence, verdict
// Stops and resumes safely: state is saved after each organiser, and --due skips the rest.
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanOrganiser, verdictFor } from '../../../lib/events/harvest.js';
import { createReader } from '../../../lib/events/reader.js';
import { nextCheck } from '../../../lib/events/schedule.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const data = (f) => path.join(root, 'data/events', f);
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const arg = (n, d) => { const a = process.argv.find((x) => x === `--${n}` || x.startsWith(`--${n}=`)); return a ? a.split('=')[1] ?? true : d; };
const key = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#:].*$/, '').toLowerCase();
const SHARED = /(facebook|instagram|linktr|google|wixsite|tiktok|youtube|wa\.me|business\.site|booking\.com|tripadvisor)/;

const orgs = new Map();
for (const o of [...load(path.join(root, 'config/organisers.json'), { organisers: [] }).organisers, ...load(data('organisers.json'), []), ...load(data('venue-sites.json'), []).map((v) => ({ ...v, kind: 'venue' }))]) {
  if (!o.website || SHARED.test(key(o.website)) || o.status === 'hidden' || orgs.has(key(o.website))) continue;
  orgs.set(key(o.website), { name: o.name, website: o.website, scanUrls: o.scan ?? [], kind: o.kind, city: o.city ?? null, types: o.types ?? [] });
}
const state = load(data('scan-state.json'), {}); const store = load(data('finds.json'), []); const byKey = new Map(store.map((x) => [`${x.source_url}|${x.start_date}`, x]));
const only = arg('only'); const now = Date.now();
let list = [...orgs].filter(([k, o]) => (!only || `${k} ${o.name}`.toLowerCase().includes(String(only).toLowerCase())) && (!arg('failed') || ['unreachable', 'http_500', 'http_503', 'out_of_time'].includes(state[k]?.result)) && (!arg('due') || !(Date.parse(state[k]?.next_check_at) > now)));
if (arg('limit')) list = list.slice(0, Number(arg('limit')));
const save = () => { fs.writeFileSync(data('scan-state.json'), JSON.stringify(state, null, 1)); fs.writeFileSync(data('finds.json'), JSON.stringify([...byKey.values()], null, 1)); };

const getPage = createReader({ fetch, resolve: (h) => dns.resolve4(h) }); const total = list.length; let done = 0; let found = 0; const why = {};
async function worker() {
  for (let next = list.shift(); next; next = list.shift()) {
    const [k, o] = next; let r;
    try { r = await Promise.race([scanOrganiser({ ...o, pageHash: arg('due') ? state[k]?.page_hash : null }, { getPage, maxDetails: o.kind === 'agency' ? 12 : 60 }), new Promise((_, no) => { setTimeout(() => no(Object.assign(new Error('slow'), { reason: 'out_of_time' })), 240_000).unref(); })]); } catch (e) { r = { items: [], pages: 0, failure: e.reason ?? 'unreadable' }; if (!e.reason) console.error(k, e.message); }
    const seen = new Date().toISOString(); done += 1; found += r.items.length; if (r.failure) why[r.failure] = (why[r.failure] ?? 0) + 1;
    if (r.same) { state[k] = { ...state[k], checked_at: seen, ...nextCheck(state[k] ?? {}, { items: [1] }) }; continue; }
    state[k] = { name: o.name, kind: o.kind, checked_at: seen, result: r.failure ?? `${r.items.length} found`, page_hash: r.pageHash ?? null,  pages: r.pages, ...nextCheck(state[k] ?? {}, r) };
    if (!r.failure) for (const [id, x] of byKey) if (x.site === k) byKey.delete(id); // what this reading no longer finds is gone
    for (const x of r.items) byKey.set(`${x.source_url}|${x.start_date}`, { ...x, organiser: o.name, organiser_kind: o.kind, site: k, last_seen: seen });
    if (r.items.length || done % 25 === 0) console.log(`${done}/${total} ${k}: ${state[k].result}`); save();
  }
}
await Promise.all(Array.from({ length: Number(arg('parallel', 8)) }, worker));
// Verdicts last, against each other: best evidence first, so the weaker copy is the duplicate.
const all = [...byKey.values()].filter((x) => (x.end_date ?? x.start_date) >= new Date(now + 3600e3).toISOString().slice(0, 10)).sort((a, b) => b.confidence - a.confidence); const have = []; const last = (y) => y.end_date ?? y.start_date;
for (const x of all) { const v = verdictFor(x, { events: [], items: have }); x.verdict = v.verdict; x.verdict_note = v.note ?? null; x.duplicate_of = v.of ?? null; have.push(x); if (v.of) { const o = all.find((y) => y.source_url === v.of && last(y) >= x.start_date); if (o && o.site !== x.site) o.also_seen = [...new Set([...(o.also_seen ?? []), x.source_url])]; } }
save(); const n = (f) => all.filter(f).length;
console.log(JSON.stringify({ organisers: total, finds: found, upcoming: all.length, new: n((x) => x.verdict === 'new'), duplicate: n((x) => x.verdict === 'duplicate'), conflict: n((x) => x.verdict === 'conflict'), for_visitors: n((x) => x.verdict === 'new' && !x.audience), high: n((x) => x.verdict === 'new' && !x.audience && x.level === 'high'), problems: all.flatMap((x) => x.problems ?? []).reduce((m, p) => ({ ...m, [p]: (m[p] ?? 0) + 1 }), {}), failures: why }, null, 1));
process.exit(0);
