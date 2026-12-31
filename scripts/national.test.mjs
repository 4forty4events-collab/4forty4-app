// The national acquisition layer: where it searches, and how it decides what it has found.
// An in-memory database with made-up places; no network, no data files.
import assert from 'node:assert/strict';
import { batchSql } from '../tools/discovery/lib/publish.mjs';
import { openDb } from '../tools/discovery/lib/db.mjs';
import { circles, confirm, kindOf, slug, refresh, cityList, sameplace, siteRows, HIJACKED } from '../tools/discovery/lib/national.mjs';
let k = 0; const ok = (c, m) => { assert.ok(c, m); k += 1; };

ok(slug('Bordj Bou Arreridj\u200e') === 'bordj-bou-arreridj' && slug('Sétif') === 'setif');
ok(kindOf('Restaurant', 'x')?.kind === 'food' && kindOf('nightclub', 'x') !== undefined && kindOf(null, 'Musée de Sétif')?.kind === 'culture');

// circles: a town gets close circles, a lone sight only a wide one, and nothing is left out
const town = Array.from({ length: 30 }, (_, i) => ({ lat: 36.19 + (i % 6) * 0.002, lng: 5.41 + Math.floor(i / 6) * 0.002 })); const lone = { lat: 36.55, lng: 5.9 };
const C = circles(null, [...town, lone]); ok(C.near.length >= 1 && C.near.length <= 3, 'one town, a few circles'); ok(C.near.every((c) => Math.abs(c.lat - 36.19) < 0.05), 'no close circle round a lone sight'); ok(C.wide.some((c) => Math.abs(c.lat - lone.lat) < 0.12), 'the lone sight is searched too');

const db = openDb(':memory:');
db.prepare("insert into regions(id, name, geometry) values ('setif', 'Sétif', '{}')").run();
const cols = (t) => db.prepare(`pragma table_info(${t})`).all().map((c) => c.name);
const add = (t, o) => { const ks = Object.keys(o); const miss = ks.filter((x) => !cols(t).includes(x)); assert.deepEqual(miss, []); db.prepare(`insert into ${t}(${ks.join(',')}) values (${ks.map(() => '?').join(',')})`).run(...Object.values(o)); };
const g = (id, name, category, lat, lng, more = {}) => add('places', { place_id: id, region_id: 'setif', name, category, lat, lng, coord_flag: 'ok', review_count: 10, ...more });
const o = (id, name, category, lat, lng) => add('overture_places', { id, name, category, lat, lng, region_id: 'setif', phones: '[]', websites: '[]', socials: '[]', sources: '[]' });
g('g1', 'Le Jasmin Doré', 'Restaurant', 36.19, 5.41); o('o1', 'Jasmin Doré', 'restaurant', 36.1901, 5.4101);       // agreed by both
g('g2', 'Le Jasmin Doré Sétif', 'Restaurant', 36.19005, 5.41, { review_count: 2 });                                 // the same place listed twice
g('g3', 'Olivier Bleu', 'Restaurant', 36.2, 5.42);                                                                  // Google alone
g('g4', 'Pharmacie Amel', 'Pharmacie', 36.2, 5.43);                                                                 // not an outing
g('g5', 'Tour Zineb', 'Restaurant', 36.21, 5.44, { coord_flag: 'placeholder_point' });                              // no real position
g('g6', 'Rose Noire', 'Restaurant', 36.22, 5.45); o('o6', 'Rose Noire', 'pharmacy', 36.22, 5.45);                   // the open record is another kind of business
g('g7', 'Café Zahra', 'Café', 36.23, 5.46); add('matches', { place_id: 'g7', venue_id: 'v7', verdict: 'duplicate', score: 1 }); // already in Purday
confirm(db, { log() {} }); const lv = Object.fromEntries(db.prepare('select place_id, level from national').all().map((r) => [r.place_id, r.level]));
assert.deepEqual(lv, { g1: 'A', g2: 'twice', g3: 'lead', g4: 'not_outing', g5: 'unlocated', g6: 'lead', g7: 'ours' }); k += 1;
ok(db.prepare("select open_source s, open_ref r from national where place_id = 'g1'").get().r === 'o1');

// matches seen wrong in the first real run, and right ones that must survive
const same = (a, kind, b, cat, d) => sameplace({ name: a }, kind, { name: b, category: cat }, d);
ok(!same('Pizza King', 'food', 'King pool', 'sports_and_recreation', 70)); ok(!same('Grillades Hamza Chwa top brachma', 'food', 'CaRmEn Brachma', 'print_media', 180)); ok(!same('Place Zahra', 'culture', 'Zahra', 'ice_cream', 38)); ok(!same('Gateaux Orion', 'food', 'Orion écho', 'social_or_community_service', 23));
ok(!same('مقهى تيطراوي', 'food', 'مقهى الدينار', 'cafe', 27)); ok(!same('Mr.Food', 'food', 'Mr Burgers', 'burger_restaurant', 34));
ok(same('Hôtel Azdif', 'stay', 'Hotel Azdif', 'hotel', 8)); ok(same('Palais du Bey', 'culture', 'Palais du Bey', 'attraction', 32)); ok(same('Restaurant Les Platanes', 'food', 'Les platanes', 'restaurant', 5));

// refresh: old searches come back once, recent ones do not, Algiers is left alone
db.prepare("insert into regions(id, name, geometry) values ('algiers', 'Algiers', '{}')").run(); db.exec("insert into keywords(id, category, term, lang, priority) values (1, 'cafe', 'café', 'fr', 1)");
const job = (cell, region, status, age) => { db.prepare('insert into cells(id, region_id, lat, lng, radius_m, level) values (?,?,1,1,2500,0)').run(cell, region); db.prepare("insert into jobs(cell_id, keyword_id, priority, status, finished_at) values (?, 1, 1, ?, datetime('now', ?))").run(cell, status, `-${age} days`); };
job(1, 'setif', 'done', 90); job(2, 'setif', 'done', 3); job(3, 'algiers', 'done', 90); job(4, 'setif', 'failed', 1);
ok(refresh(db, { days: 60, log() {} }) === 2 && refresh(db, { days: 60, log() {} }) === 0, 'only what is old or failed, and only once');
// every row carries its own city: nothing outside the capital is written as "Algiers"
ok(cityList().length === 10 && cityList().some((c) => c.name === 'Sétif')); const row = { gid: 'g1', name: "L'Olivier", raw_category: 'restaurant', lat: 36.19, lng: 5.41, attributions: [] };
const sql = batchSql([{ ...row, city: 'Sétif' }], 'b'); ok(sql.includes("'Sétif')") && !sql.includes("'Algiers'") && sql.includes("L''Olivier")); ok(batchSql([row], 'b').includes("'Algiers')"), 'the Algiers batches stay as they were');
// websites worth reading: a confirmed place before a lead, never one already read
for (const id of ['g1', 'g3']) { db.prepare("update places set website = ?, website_kind = 'website' where place_id = ?").run(`https://${id}.example`, id); db.prepare('update national set website = 1 where place_id = ?').run(id); }
ok(siteRows(db).map((r) => r.place_id).join() === 'g1,g3');
ok(HIJACKED.test('INDOWD Daftar Akun Simple') && HIJACKED.test('Slot Gacor hari ini') && !HIJACKED.test('Grand Hôtel Cirta — Constantine') && !HIJACKED.test('Restaurant Le Situé'));
console.log(`national: ${k} checks passed`);
