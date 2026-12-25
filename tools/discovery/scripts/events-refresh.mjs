// Re-checks ingested events against their source pages and writes UPDATE SQL for review.
// Never deletes and never runs anything itself.
//
//   node tools/discovery/scripts/events-refresh.mjs <events.json> <out-dir>
//     events.json: [{ "id", "source_url", "start_time", "status" }] — upcoming events with a
//                  source_url (read-only export, e.g.
//                  select id, source_url, start_time, status from events
//                   where source_url is not null and coalesce(end_time, start_time) >= now();)
//     writes <out-dir>/events-refresh.sql and <out-dir>/events-refresh-report.json
//
// Per event, from what the page says now (Design Bible: nothing inferred):
//   found, scheduled & offers open  -> status 'scheduled', last_verified_at = now()
//   found, every offer SoldOut      -> status 'sold_out'
//   found, EventCancelled/Postponed -> status 'cancelled' / 'postponed'
//   page answered, date not on it   -> reported as 'gone' (could be moved or withdrawn;
//                                      a person decides; last_verified_at stays old)
//   page failed                     -> reported, nothing changes
// Requires migration 20261225170000_event_status.sql (status incl. sold_out, last_verified_at).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(path.join(here, '../../../noop.js'));
const babel = req('@babel/core');
const { code } = babel.transformFileSync(path.join(here, '../../../lib/events/jsonld.js'), { babelrc: false, configFile: false, plugins: [req.resolve('@babel/plugin-transform-modules-commonjs')] });
const mod = { exports: {} }; new Function('module', 'exports', code)(mod, mod.exports);
const { extractEvents, startConflict } = mod.exports;

const [eventsPath, outDir] = process.argv.slice(2);
const events = JSON.parse(fs.readFileSync(eventsPath, 'utf8'));
const get = (url) => new Promise((resolve) => execFile('curl', ['-sL', '--connect-timeout', '15', '--max-time', '30', '--max-filesize', '5000000', '-A', 'Mozilla/5.0 (Purday event check)', url], { maxBuffer: 20e6 }, (e, out) => resolve(e ? '' : out)));
const sql = (v) => `'${String(v).replace(/'/g, "''")}'`;
export const statusFrom = (e) => (e.status !== 'scheduled' ? e.status : e.soldOut ? 'sold_out' : 'scheduled');

const bySource = new Map();
for (const ev of events) bySource.set(ev.source_url, [...(bySource.get(ev.source_url) ?? []), ev]);

const report = []; const updates = [];
for (const [url, list] of bySource) {
  const html = await get(url);
  if (!html) { for (const ev of list) report.push({ id: ev.id, url, outcome: 'page_failed' }); continue; }
  const onPage = extractEvents(html, { pageUrl: url, now: 0 }); // now: 0 keeps every stated date
  for (const ev of list) {
    const hit = onPage.find((e) => Date.parse(e.startTime) === Date.parse(ev.start_time));
    if (!hit) { report.push({ id: ev.id, url, start: ev.start_time, outcome: 'gone' }); continue; }
    const next = statusFrom(hit);
    report.push({ id: ev.id, url, start: ev.start_time, outcome: 'verified', from: ev.status ?? 'scheduled', to: next, timeConflict: startConflict(hit) });
    updates.push(`update public.events set status = ${sql(next)}, last_verified_at = now() where id = ${sql(ev.id)} and source_url = ${sql(url)};`);
  }
  await new Promise((r) => setTimeout(r, 800));
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'events-refresh.sql'), [`-- generated ${new Date().toISOString()}: ${updates.length} verified, ${report.filter((r) => r.outcome === 'gone').length} gone, ${report.filter((r) => r.outcome === 'page_failed').length} page failures. Review before running.`, 'begin;', ...updates, 'commit;'].join('\n') + '\n');
fs.writeFileSync(path.join(outDir, 'events-refresh-report.json'), JSON.stringify(report, null, 1));
console.log(`refresh: ${events.length} events, ${updates.length} verified, ${report.filter((r) => r.outcome === 'gone').length} gone, ${report.filter((r) => r.outcome === 'page_failed').length} failed`);
