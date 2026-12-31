// The one collector. A lock lets only one run at a time; it works circle by circle, asking many terms in a single small
// process, and saves each circle before starting the next. Killed at any moment, it loses at most the circle it was on.
import fs from 'node:fs'; import path from 'node:path';
import { DATA } from './db.mjs'; import { takeLock as take, freeLock } from './lock.mjs'; import { searchBatch } from './gosom.mjs'; import { memoryGate, stats as mem } from './resources.mjs';

const LOCK = path.join(DATA, 'collector.lock');
export const takeLock = (file = LOCK) => take(file);
// The next circle: whatever is first in the queue, with every other term waiting there in the same tier.
export function nextCircle(db, { max = 12, maxP = 3 } = {}) {
  const first = db.prepare("select j.priority, j.cell_id from jobs j join cells c on c.id = j.cell_id where j.status = 'pending' and j.priority < ? and c.region_id <> 'algiers' order by j.priority, j.id limit 1").get((maxP + 1) * 1e6); if (!first) return null;
  const tier = (Math.floor(first.priority / 1e6) + 1) * 1e6;
  return db.prepare("select j.id, j.attempts, j.keyword_id, c.id cell_id, c.lat, c.lng, c.radius_m, c.level, c.region_id, k.term from jobs j join cells c on c.id = j.cell_id join keywords k on k.id = j.keyword_id where j.status = 'pending' and j.cell_id = ? and j.priority < ? order by j.priority, j.id limit ?").all(first.cell_id, tier, max);
}
export async function collect(db, { minutes = 60, max = 12, maxP = 3, splitAt = 60, maxLevel = 3, store, split, log = console.log, search = searchBatch, freeGb = () => Infinity, gapMs = 2500, gate = memoryGate, record = (l) => fs.appendFileSync(path.join(DATA, 'logs', 'searches.log'), l), stopFile = path.join(DATA, 'STOP'), lock = LOCK } = {}) {
  if (!takeLock(lock)) { log('collect: another collector is running; nothing started'); return null; }
  db.prepare("update jobs set status = 'pending' where status = 'running'").run(); const until = Date.now() + minutes * 60e3; const boss = Number(process.env.SUPERVISOR_PID) || 0; const orphan = () => { if (!boss) return false; try { process.kill(boss, 0); return false; } catch { return true; } }; // its supervisor is gone: finish the circle and leave
  const stop = () => orphan() || fs.existsSync(stopFile) || (!!process.env.COLLECT_STOP && fs.existsSync(process.env.COLLECT_STOP)); const S = { circles: 0, searches: 0, results: 0, fresh: 0, retry: 0 }; let bad = 0;
  const run = db.prepare("update jobs set status = 'running', started_at = datetime('now'), attempts = attempts + 1 where id = ?"); const fin = db.prepare("update jobs set status = ?, results = ?, new_places = ?, capped = ?, error = ?, finished_at = datetime('now'), duration_ms = ? where id = ?");
  while (Date.now() < until && !stop()) {
    if (freeGb() < 3) { log('collect: stop, less than 3 GB free on the disk'); break; } await gate(log, 'collector ', stop); if (stop()) break;
    const J = nextCircle(db, { max, maxP }); if (!J?.length) { log('collect: the queue is empty'); break; } for (const j of J) run.run(j.id);
    const r = await search({ lat: J[0].lat, lng: J[0].lng, radiusM: J[0].radius_m, terms: J.map((j) => ({ id: j.id, term: j.term })) }); const whole = r.code === 0 && !r.timedOut && !r.errors.length; let got = 0; let fresh = 0;
    for (const j of J) { const L = r.by.get(String(j.id)) ?? []; const ms = Math.round(r.ms / J.length);
      if (!L.length && !whole) { fin.run(j.attempts + 1 >= 3 ? 'failed' : 'pending', 0, 0, 0, (r.errors.join(' | ') || `exit ${r.code}${r.timedOut ? ' timeout' : ''}`).slice(0, 300), ms, j.id); S.retry += 1; continue; } // silence after an error is not "nothing there"
      const n = store(j, L, j.region_id); const full = L.length >= splitAt ? 1 : 0; fin.run('done', L.length, n, full, null, ms, j.id); record(`${new Date().toISOString()} ${j.region_id} circle ${j.cell_id} "${j.term}" ${L.length} results ${n} new\n`); if (full && j.level < maxLevel && (j.level < 1 || n / L.length >= 0.1)) split(j); got += L.length; fresh += n; S.searches += 1; }
    S.circles += 1; S.results += got; S.fresh += fresh; log(`collect ${J[0].region_id} circle ${J[0].cell_id} L${J[0].level} ${J[0].radius_m | 0} m: ${J.length} terms, ${got} results, ${fresh} new (${(r.ms / 1000).toFixed(0)} s)${whole ? '' : ` PROBLEM ${r.errors[0]?.slice(0, 120) ?? r.code}`}`);
    // Refused or failing: slow down, then stop asking. Never argued with.
    bad = got || whole ? 0 : bad + 1; if (r.blocked || bad >= 3) { log('collect: refused or failing, resting 15 minutes'); const t = Date.now() + 15 * 60e3; while (Date.now() < t && !stop()) await new Promise((s) => setTimeout(s, 5000)); bad = 0; } else await new Promise((s) => setTimeout(s, gapMs));
  }
  db.prepare("update jobs set status = 'pending' where status = 'running'").run(); log(`collect finished: ${JSON.stringify(S)}; lowest free memory ${mem.minFreeMb} MB`); freeLock(lock); return S;
}
