// Moment engine: right-now picks and walkable chains, all from real hours + coordinates.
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
const M = require(path.join(process.argv[2], 'lib/moment/moment.js'));

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const week = (v) => Object.fromEntries(DAYS.map((d) => [d, v]));
const EVENING = new Date('2026-12-15T19:00:00'); // Tuesday 19:00 on the market clock
const MORNING = new Date('2026-12-15T09:00:00');
// ~111 m per 0.001 deg latitude
const v = (id, category, hours, dLat = 0, extra = {}) => ({ kind: 'venue', id, title: id, category, hours, latitude: 36.76 + dLat, longitude: 3.05, rating: 4.2, ...extra });

t('moment of day follows the market clock, late wraps past midnight', () => {
  assert.equal(M.momentOf(MORNING).key, 'morning');
  assert.equal(M.momentOf(new Date('2026-12-15T12:30:00')).key, 'lunch');
  assert.equal(M.momentOf(EVENING).key, 'evening');
  assert.equal(M.momentOf(new Date('2026-12-15T23:30:00')).key, 'late');
  assert.equal(M.momentOf(new Date('2026-12-16T01:15:00')).key, 'late');
  assert.equal(M.momentOf(new Date('2026-12-16T03:00:00')).key, 'night');
});

t('right now: only places open now for at least 45 min; unknown hours never shown', () => {
  const r = M.pickRightNow([
    v('open', 'restaurant', week('11 AM–11 PM')),
    v('closing', 'restaurant', week('11 AM–7:30 PM')),
    v('closed', 'cafe', week('Closed')),
    v('unknown', 'cafe', null),
    v('garbled', 'cafe', week('ask the owner')),
  ], { now: EVENING });
  assert.deepEqual(r.picks.map((p) => p.item.id), ['open']);
  assert.equal(r.picks[0].closesAt, '23:00');
});

t('right now: fits the moment (evening prefers restaurants over museums)', () => {
  const r = M.pickRightNow([v('museum', 'culture', week('9 AM–11 PM')), v('dinner', 'restaurant', week('9 AM–11 PM'))], { now: EVENING });
  assert.equal(r.picks[0].item.id, 'dinner');
  assert.equal(r.moment, 'evening');
});

t('right now: at most two of one category; hotels never appear', () => {
  const list = [1, 2, 3, 4].map((i) => v(`r${i}`, 'restaurant', week('9 AM–11 PM'))).concat([v('h', 'hotel', week('Open 24 hours'))]);
  const r = M.pickRightNow(list, { now: EVENING });
  assert.equal(r.picks.length, 2);
  assert.ok(r.picks.every((p) => p.item.category === 'restaurant'));
});

t('right now: walking minutes only with a real origin, and only when walkable', () => {
  const near = M.pickRightNow([v('a', 'restaurant', week('9 AM–11 PM'), 0.005)], { now: EVENING, origin: { lat: 36.76, lng: 3.05 } });
  assert.ok(near.picks[0].walk >= 8 && near.picks[0].walk <= 12, String(near.picks[0].walk));
  const none = M.pickRightNow([v('a', 'restaurant', week('9 AM–11 PM'))], { now: EVENING });
  assert.equal(none.picks[0].walk, null);
});

t('chain: after dinner comes a cafe that is still open on arrival, not another restaurant', () => {
  const anchor = v('dinner', 'restaurant', week('11 AM–11 PM'));
  const c = M.buildChain({ anchor, now: EVENING, candidates: [
    v('r2', 'restaurant', week('11 AM–11 PM'), 0.002),
    v('cafeShut', 'cafe', week('8 AM–8 PM'), 0.002),      // closes before you'd get there (19:00+75min)
    v('cafeLate', 'cafe', week('8 AM–1 AM'), 0.003),
  ], maxStops: 1 });
  assert.equal(c.stops[0].isAnchor, true);
  assert.equal(c.stops[1].item.id, 'cafeLate');
  assert.equal(c.stops[1].arriveMin, 75 + c.stops[1].walkMins);
  assert.equal(c.stops[1].closesAt, '01:00');
});

t('chain: legs longer than the walking limit are skipped', () => {
  const c = M.buildChain({ anchor: v('a', 'restaurant', week('11 AM–11 PM')), now: EVENING, candidates: [v('far', 'cafe', week('8 AM–1 AM'), 0.05)] });
  assert.equal(c.stops.length, 1);
  assert.equal(c.reason, 'nothingOpen');
});

t('chain: a time budget is respected from a plain origin', () => {
  const c = M.buildChain({ origin: { lat: 36.76, lng: 3.05 }, now: MORNING, budget: 120, maxStops: 5, candidates: [
    v('c1', 'cafe', week('7 AM–10 PM'), 0.001), v('m1', 'culture', week('9 AM–5 PM'), 0.003), v('o1', 'outdoor', week('Open 24 hours'), 0.005), v('c2', 'cafe', week('7 AM–10 PM'), 0.006),
  ] });
  assert.ok(c.stops.length >= 2, String(c.stops.length));
  assert.ok(c.totalMins <= 120, String(c.totalMins));
  assert.ok(c.stops.every((s) => !s.isAnchor));
});

t('chain: a mood leads the first stop only', () => {
  const c = M.buildChain({ origin: { lat: 36.76, lng: 3.05 }, now: EVENING, lead: ['cafe'], maxStops: 2, candidates: [
    v('r1', 'restaurant', week('11 AM–11 PM'), 0.001, { rating: 4.9 }), v('c1', 'cafe', week('8 AM–1 AM'), 0.002),
  ] });
  assert.equal(c.stops[0].item.id, 'c1');
  assert.equal(c.stops[1].item.id, 'r1');
});

t('late at night, parks and sights are never suggested even if listed 24 hours', () => {
  const LATE = new Date('2026-12-16T00:55:00');
  const r = M.pickRightNow([v('park', 'outdoor', week('Open 24 hours')), v('cafe', 'cafe', week('Open 24 hours'))], { now: LATE });
  assert.deepEqual(r.picks.map((p) => p.item.id), ['cafe']);
  const c = M.buildChain({ origin: { lat: 36.76, lng: 3.05 }, now: LATE, maxStops: 3, candidates: [v('park', 'outdoor', week('Open 24 hours'), 0.001)] });
  assert.equal(c.stops.length, 0);
});

t('chain: no location -> explicit reason, no stops', () => {
  const c = M.buildChain({ candidates: [], now: EVENING });
  assert.equal(c.reason, 'noLocation');
});

t('walking route url threads every stop as a waypoint', () => {
  const u = M.walkingRouteUrl([{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }, { lat: 5, lng: 6 }]);
  assert.ok(u.includes('origin=1,2') && u.includes('destination=5,6') && u.includes('waypoints=3%2C4') && u.includes('travelmode=walking'), u);
  assert.equal(M.walkingRouteUrl([{ lat: 1, lng: 2 }]), null);
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
