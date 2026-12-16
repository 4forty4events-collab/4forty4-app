// Taste profile: built only from real signals, decays with age, needs enough history,
// and changes ranking (never filtering) in Right now.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name, '']); }
  catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); }
}
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const T = require(path.join(process.argv[2], 'lib/taste/taste.js'));
const M = require(path.join(process.argv[2], 'lib/moment/moment.js'));
const NOW = new Date('2026-12-15T19:00:00').getTime();
const DAY = 864e5;
const sig = (id, category, type, daysAgo = 0) => ({ id, category, type, at: NOW - daysAgo * DAY });

t('no taste below 3 distinct places (no pretending)', () => {
  assert.equal(T.buildTaste([], { now: NOW }), null);
  assert.equal(T.buildTaste([sig('a', 'cafe', 'favorite'), sig('a', 'cafe', 'view'), sig('b', 'cafe', 'view')], { now: NOW }), null);
  assert.ok(T.buildTaste([sig('a', 'cafe', 'favorite'), sig('b', 'cafe', 'view'), sig('c', 'culture', 'view')], { now: NOW }));
});

t('ignores signals without a category or with an unknown type', () => {
  const r = T.buildTaste([sig('a', null, 'favorite'), sig('b', 'cafe', 'like'), sig('c', 'cafe', 'view'), sig('d', 'cafe', 'view')], { now: NOW });
  assert.equal(r, null);
});

t('saves and outing stops outweigh browsing', () => {
  const r = T.buildTaste([
    sig('a', 'culture', 'favorite'), sig('b', 'culture', 'stop'),
    sig('c', 'restaurant', 'view'), sig('d', 'restaurant', 'view'), sig('e', 'restaurant', 'view'),
  ], { now: NOW });
  assert.equal(r.top[0], 'culture');
  assert.ok(['saves', 'stops'].includes(r.why), r.why); // favourite (3) and stop (3) beat 3 views (3x1)
});

t('the same place viewed many times counts once', () => {
  const many = Array.from({ length: 20 }, () => sig('x', 'nightlife', 'view'));
  const r = T.buildTaste([...many, sig('a', 'cafe', 'favorite'), sig('b', 'cafe', 'view')], { now: NOW });
  assert.equal(r.top[0], 'cafe');
  assert.equal(r.places, 3);
});

t('old signals fade (45-day half-life)', () => {
  const r = T.buildTaste([
    sig('a', 'shopping', 'favorite', 200), sig('b', 'shopping', 'favorite', 200),
    sig('c', 'cafe', 'favorite', 1), sig('d', 'outdoor', 'view', 1),
  ], { now: NOW });
  assert.equal(r.top[0], 'cafe');
});

t('top holds at most 3 categories that carry real weight', () => {
  const r = T.buildTaste([
    sig('a', 'cafe', 'favorite'), sig('b', 'cafe', 'favorite'), sig('c', 'cafe', 'favorite'),
    sig('d', 'culture', 'favorite'), sig('e', 'culture', 'favorite'),
    sig('f', 'outdoor', 'view'), sig('g', 'shopping', 'view'), sig('h', 'sports', 'view'),
  ], { now: NOW });
  assert.deepEqual(r.top, ['cafe', 'culture']);
  assert.ok(r.knownIds.includes('h'));
});

t('tasteFit and isForYou are relative to the strongest category', () => {
  const r = T.buildTaste([sig('a', 'cafe', 'favorite'), sig('b', 'cafe', 'favorite'), sig('c', 'culture', 'favorite'), sig('d', 'outdoor', 'view')], { now: NOW });
  assert.equal(T.tasteFit(r, 'cafe'), 1);
  assert.equal(T.tasteFit(r, 'nightlife'), 0);
  assert.equal(T.tasteFit(null, 'cafe'), 0);
  assert.ok(T.isForYou(r, 'cafe') && T.isForYou(r, 'culture'));
  assert.ok(!T.isForYou(r, 'outdoor'));
});

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const allDay = Object.fromEntries(DAYS.map((d) => [d, '8 AM–11:30 PM']));
const v = (id, category, rating, dLat = 0) => ({ id, kind: 'venue', category, rating, reviewCount: 10, hours: allDay, latitude: 36.77 + dLat, longitude: 3.06 });
const EVE = new Date('2026-12-15T19:00:00');

t('Right now: taste lifts their kind of place but keeps the others', () => {
  const pool = [v('r1', 'restaurant', 4.6), v('r2', 'restaurant', 4.5), v('c1', 'cafe', 4.2), v('c2', 'cafe', 4.1), v('n1', 'nightlife', 4.4)];
  const base = M.pickRightNow(pool, { now: EVE, origin: { lat: 36.77, lng: 3.06 } }).picks.map((p) => p.item.id);
  // Taste nudges within what suits the hour (it doesn't turn dinner time into coffee time):
  // nightlife fits the evening, so a nightlife lover sees it rise.
  const taste = T.buildTaste([sig('a', 'nightlife', 'favorite'), sig('b', 'nightlife', 'favorite'), sig('c', 'nightlife', 'stop')], { now: NOW });
  const picks = M.pickRightNow(pool, { now: EVE, origin: { lat: 36.77, lng: 3.06 }, taste }).picks;
  const ids = picks.map((p) => p.item.id);
  assert.ok(ids.indexOf('n1') < base.indexOf('n1'), `${base} -> ${ids}`);
  assert.deepEqual([...ids].sort(), [...base].sort()); // nothing hidden
  assert.ok(picks.find((p) => p.item.id === 'n1').forYou);
  assert.ok(!picks.find((p) => p.item.id === 'r1').forYou);
});

t('Right now: without taste nothing is tagged for you', () => {
  const picks = M.pickRightNow([v('c1', 'cafe', 4.2), v('r1', 'restaurant', 4.6)], { now: EVE, origin: { lat: 36.77, lng: 3.06 } }).picks;
  assert.ok(picks.every((p) => !p.forYou));
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
