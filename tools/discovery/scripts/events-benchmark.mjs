// How good is the page check? Runs lib/events/facts.js on saved source pages and compares it with
// decisions a person made by reading those same pages. Local files only (pages are not in git).
//   node tools/discovery/scripts/events-benchmark.mjs [--all]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settle } from '../../../lib/events/facts.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/events/qc'); const now = Date.parse('2026-12-26T13:00:00Z');
const rows = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')); const n = {}; const add = (k) => { n[k] = (n[k] ?? 0) + 1; }; const wrong = []; const show = process.argv.includes('--all');
for (const { id, decision, row, truth, why } of rows) {
  const r = settle({ title: row.title, url: row.source_url, startDate: row.start_date, endDate: row.end_date, time: row.start_time, venue: row.place, address: row.address, place: row.city, price: row.price, currency: row.currency, trip: row.category === 'tourism', notes: row.notes }, fs.readFileSync(path.join(dir, 'pages', `${id}.html`), 'utf8'), { now });
  const x = r.item; const ready = !r.problems.length && !x.specialist; const said = decision === 'publish'; const diff = [];
  if (said) { const eq = (f, a, b) => { if ((a ?? null) !== (b ?? null)) diff.push(`${f}: ${a ?? '-'} (person: ${b ?? '-'})`); }; eq('start', x.startDate, truth.start_date); eq('end', x.endDate, truth.end_date === truth.start_date ? null : truth.end_date); eq('time', x.time, truth.start_time); eq('price', x.price, truth.price); if (!x.trip && (x.venue ?? '').split(',')[0].trim() !== (truth.place ?? '').split(',')[0].trim()) diff.push(`hall: ${x.venue} (person: ${truth.place})`); if (!x.trip && truth.city && x.town && x.town !== truth.city) diff.push(`town: ${x.town} (person: ${truth.city})`); }
  add(said ? (ready ? (diff.length ? 'published with a difference' : 'published, right') : 'held, person would publish') : ready ? `PASSED but person held (${decision})` : `held, right (${decision})`);
  if (diff.length || said !== ready || show) wrong.push(`${id} ${decision} ${ready ? 'ready' : r.problems.concat(x.specialist ? 'specialist' : [])} | ${row.title.slice(0, 50)} | ${diff.join('; ')}${said ? '' : ` | ${why}`}`);
}
console.log(wrong.join('\n')); console.log(n);
