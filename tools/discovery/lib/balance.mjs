// Is the country really covered? An empty queue is not an answer. Province by province and kind by kind: how much was asked,
// what it still brings, what was found and what is confirmed. Then the queue is put in order, and thin spots are asked again
// with every word we have before anything is called finished.
import fs from 'node:fs'; import path from 'node:path'; import { DATA, tx } from './db.mjs'; import { config } from './national.mjs';
export const NEED = { nightlife: 3, entertainment: 3, culture: 5, outdoor: 5, stay: 5, food: 15 }; const RARE = new Set(['nightlife', 'entertainment', 'outdoor', 'stay', 'premium']);
const KIND = { nightlife: 'nightlife', 'sweep:night': 'nightlife', entertainment: 'entertainment', 'sweep:activity': 'entertainment', outdoor: 'outdoor', attraction: 'culture', 'sweep:hidden': 'culture', stay: 'stay', 'sweep:stay': 'stay', cafe: 'food', restaurant: 'food', 'sweep:food': 'food' };
export const kindOfTerm = (c) => KIND[c] ?? null;
// A term that has been asked 60 times and brings almost nothing new waits its turn; it is never dropped. Rare kinds wait less.
export const tierOf = ({ p, asked, fresh, kind }) => (asked >= 60 && fresh / asked < 0.1 ? Math.max(p, RARE.has(kind) ? 2 : 3) : p);
export function rebalance(db, { log = console.log } = {}) {
  const c = config(); const P = new Map([...c.near, ...c.wide].map((t) => [t.t, t.p])); let moved = 0; const up = db.prepare('update jobs set priority = priority % 1000000 + ? where keyword_id = ? and status = \'pending\' and priority >= 1000000 and priority < 4000000 and cast(priority / 1000000 as int) <> ?');
  const K = db.prepare("select k.id, k.term, k.category, count(*) asked, sum(j.new_places) fresh from jobs j join keywords k on k.id = j.keyword_id join cells c on c.id = j.cell_id where c.region_id <> 'algiers' and j.status = 'done' group by k.id").all();
  tx(db, () => { for (const k of K) { if (!P.has(k.term)) continue; const t = tierOf({ p: P.get(k.term), asked: k.asked, fresh: k.fresh ?? 0, kind: kindOfTerm(k.category) }); moved += up.run(t * 1e6, k.id, t).changes; } }); if (moved) log(`balance: ${moved} waiting searches re-ordered by what their terms really bring`); return moved;
}
// board: scoreboard.json. -> one row per province and kind, with an honest word for its state
export function assess(db, board) {
  const A = {}; for (const r of db.prepare("select c.region_id r, k.category c, sum(j.status = 'done') done, sum(j.status = 'pending') waiting, sum(case when j.status = 'done' then j.new_places else 0 end) fresh from jobs j join keywords k on k.id = j.keyword_id join cells c on c.id = j.cell_id where c.region_id <> 'algiers' and j.status in ('done', 'pending') group by 1, 2").all()) { const k = kindOfTerm(r.c); if (!k) continue; const a = ((A[r.r] ??= {})[k] ??= { done: 0, waiting: 0, fresh: 0 }); a.done += r.done; a.waiting += r.waiting; a.fresh += r.fresh ?? 0; }
  return Object.entries(board.provinces).flatMap(([r, t]) => Object.keys(NEED).map((k) => { const a = A[r]?.[k] ?? { done: 0, waiting: 0, fresh: 0 }; const u = t.kinds[k]?.unique ?? 0; const v = t.kinds[k]?.verified ?? 0;
    const state = !a.done ? 'not asked yet' : a.waiting ? 'still asking' : v >= NEED[k] ? 'covered' : u >= NEED[k] ? 'found, not confirmed' : 'asked, little found'; return { province: r, kind: k, asked: a.done, waiting: a.waiting, unique: u, verified: v, state }; }));
}
// Thin and nothing waiting: every near word of that kind goes to the province's busiest wide circles. Once only (insert or ignore).
export function deepen(db, rows, { circles = 8, log = console.log } = {}) {
  const c = config(); let n = 0; const kid = db.prepare('select id, category from keywords where term = ?'); const cs = db.prepare('select c.id from cells c left join jobs j on j.cell_id = c.id where c.region_id = ? and c.level = 0 and c.radius_m > 5000 group by c.id order by coalesce(sum(j.results), 0) desc, c.id limit ?'); const ij = db.prepare('insert or ignore into jobs(cell_id, keyword_id, priority) values (?,?,?)');
  tx(db, () => { for (const r of rows) { if (r.waiting || r.state === 'covered') continue; const T = c.near.map((t) => kid.get(t.t)).filter((k) => k && kindOfTerm(k.category) === r.kind); cs.all(r.province, circles).forEach((cell, i) => { for (const k of T) n += ij.run(cell.id, k.id, 1e6 + i * 1000).changes; }); } }); log(`deepen: ${n} further searches for provinces and kinds that are still thin`); return n;
}
export function writeAssessment(rows) { const S = {}; for (const r of rows) (S[r.state] ??= []).push(`${r.province}: ${r.kind}`); const f = path.join(DATA, 'national', 'assessment'); fs.writeFileSync(`${f}.json`, JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
  fs.writeFileSync(`${f}.md`, `# Is it covered? ${new Date().toISOString().slice(0, 16)}\n\n${Object.entries(S).map(([k, L]) => `${k}: ${L.length}`).join('; ')}\n\n| Province | Kind | Asked | Waiting | Unique | Confirmed | State |\n|---|---|---|---|---|---|---|\n${rows.map((r) => `| ${r.province} | ${r.kind} | ${r.asked} | ${r.waiting} | ${r.unique} | ${r.verified} | ${r.state} |`).join('\n')}\n`); return Object.fromEntries(Object.entries(S).map(([k, L]) => [k, L.length])); }
