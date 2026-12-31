// The collector: one at a time, circle by circle, everything saved as it goes. A made-up scraper, no network.
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { openDb } from '../tools/discovery/lib/db.mjs'; import { collect, nextCircle, takeLock } from '../tools/discovery/lib/collect.mjs';
let k = 0; const ok = (c, m) => { assert.ok(c, m); k += 1; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-')); const lock = path.join(dir, 'lock'); const stopFile = path.join(dir, 'STOP'); const db = openDb(':memory:');
db.exec("insert into regions(id, name, geometry) values ('oran','Oran','{}'),('algiers','Algiers','{}'); insert into keywords(id, category, term, lang, priority) values (1,'nightlife','cabaret','fr',1),(2,'nightlife','pub','fr',1),(3,'cafe','café','fr',2); insert into cells(id, region_id, lat, lng, radius_m, level) values (1,'oran',35.7,-0.6,2500,0),(2,'oran',35.8,-0.6,2500,0),(3,'algiers',36.7,3,2500,0); insert into jobs(cell_id, keyword_id, priority, status) values (1,1,1000010,'pending'),(1,2,1000010,'done'),(2,1,1001010,'pending'),(2,2,1001010,'running'),(1,3,2000010,'pending'),(3,1,5,'pending');");
ok(nextCircle(db).length === 1, 'a finished search is not asked again, a later tier waits, Algiers is not touched');
const asked = []; const saved = []; let fail = true;
const search = async ({ terms }) => { asked.push(terms.map((t) => t.term).join('+')); const by = new Map(terms.map((t) => [String(t.id), t.term === 'pub' ? [] : [{ place_id: `${t.term}-${asked.length}` }]])); if (terms.length === 2 && fail) { fail = false; return { by, code: 0, timedOut: false, errors: ['{"level":"error"}'], blocked: false, ms: 10 }; } return { by, code: 0, timedOut: false, errors: [], blocked: false, ms: 10 }; };
const args = { minutes: 1, search, store: (j, L) => { saved.push([j.id, L.length]); return L.length; }, split: () => {}, log() {}, record() {}, gate: async () => {}, gapMs: 0, lock, stopFile };
const s = await collect(db, args); const st = db.prepare('select id, status, attempts, results from jobs order by id').all();
ok(st.slice(0, 5).every((j) => j.status === 'done'), 'everything waiting outside Algiers is done, the interrupted one included'); ok(st[5].status === 'pending');
ok(asked[0] === 'cabaret' && asked[1] === 'cabaret+pub' && asked[2] === 'pub', 'many terms in one run; the silent one is asked again after an error'); ok(st[2].attempts === 1 && s.retry === 1 && s.searches === 4);
ok(!fs.existsSync(lock), 'the lock is given back'); fs.writeFileSync(lock, String(process.ppid)); ok(!takeLock(lock) && (await collect(db, args)) === null, 'a second collector does not start'); fs.writeFileSync(lock, '999999999'); ok(takeLock(lock), 'the lock of a dead run is taken over');
console.log(`collect: ${k} checks passed`);
