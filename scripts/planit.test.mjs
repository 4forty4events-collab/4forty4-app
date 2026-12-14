// PlanIt scenario maths: totals, conflicts, scenario ops, budget caps, switch impact, badges.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name, '']); }
  catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); }
}
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const P = require(path.join(process.argv[2], 'lib/planit/scenario.js'));

const ALG = { lat: 36.7538, lng: 3.0588 };
const near = (dLat) => ({ lat: ALG.lat + dLat, lng: ALG.lng });
const items = [
  { id: 'a', title: 'Cafe', sortOrder: 0, startTime: '10:00', durationMins: 60, pricePerPerson: 500, role: 'primary', state: 'upcoming', ...near(0) },
  { id: 'b', title: 'Museum', sortOrder: 10, startTime: '11:00', durationMins: 90, pricePerPerson: 1000, role: 'must_visit', state: 'upcoming', ...near(0.009) },
  { id: 'c', title: 'Lunch', sortOrder: 20, startTime: '13:00', durationMins: 60, pricePerPerson: 1500, role: 'flexible', state: 'upcoming', ...near(0.010) },
  { id: 'd', title: 'Gelato', sortOrder: 30, startTime: '14:30', durationMins: 30, pricePerPerson: null, role: 'optional', state: 'upcoming', ...near(0.011) },
];

t('toMins/fromMins round-trip and reject junk', () => {
  assert.equal(P.toMins('09:30'), 570);
  assert.equal(P.fromMins(570), '09:30');
  assert.equal(P.toMins('25:00'), null);
  assert.equal(P.toMins('nope'), null);
});

t('stopCost prefers your estimate, labels sources, null when unknown', () => {
  assert.deepEqual(P.stopCost({ estCost: 800, pricePerPerson: 500 }), { amount: 800, source: 'yours' });
  assert.deepEqual(P.stopCost({ pricePerPerson: 500 }), { amount: 500, source: 'listed' });
  assert.deepEqual(P.stopCost({ pricePerPerson: 500, priceEstimated: true }), { amount: 500, source: 'estimated' });
  assert.deepEqual(P.stopCost({}), { amount: null, source: null });
});

t('planTotals counts unpriced stops instead of treating them as zero', () => {
  const tt = P.planTotals(items, { budget: 2500 });
  assert.equal(tt.total, 3000);
  assert.equal(tt.unpriced, 1);
  assert.equal(tt.isEstimate, true);
  assert.equal(tt.overBudget, true);
  assert.equal(tt.remaining, -500);
  assert.equal(tt.finish, '15:00');
  assert.equal(tt.mustVisit, 1);
});

t('planTotals ignores skipped/cancelled stops', () => {
  const tt = P.planTotals(items.map((x) => (x.id === 'c' ? { ...x, state: 'skipped' } : x)));
  assert.equal(tt.total, 1500);
  assert.equal(tt.stops, 3);
});

t('finish is null when the last stop has no duration', () => {
  const tt = P.planTotals(items.map((x) => (x.id === 'd' ? { ...x, durationMins: null } : x)));
  assert.equal(tt.finish, null);
});

t('scheduleConflicts finds an overlap including the walking estimate', () => {
  // Cafe 10:00 + 60 + ~13 min walk (1 km) runs into Museum at 11:00
  const c = P.scheduleConflicts(items);
  const hit = c.find((x) => x.itemId === 'b');
  assert.ok(hit, 'expected a conflict on b');
  assert.equal(hit.travelIncluded, true);
  assert.ok(hit.lateBy > 0);
});

t('scheduleConflicts reports nothing when times are missing', () => {
  assert.equal(P.scheduleConflicts(items.map((x) => ({ ...x, startTime: null }))).length, 0);
});

t('applyOps refuses to remove a must-visit without confirmation', () => {
  const r = P.applyOps(items, [{ op: 'remove', item: 'b' }]);
  assert.equal(r.items.length, 4);
  assert.equal(r.errors.length, 1);
  const ok = P.applyOps(items, [{ op: 'remove', item: 'b', confirm_must_visit: true }]);
  assert.equal(ok.items.length, 3);
});

t('applyOps never touches a completed stop', () => {
  const done = items.map((x) => (x.id === 'a' ? { ...x, state: 'completed' } : x));
  const r = P.applyOps(done, [{ op: 'skip', item: 'a' }, { op: 'remove', item: 'a' }]);
  assert.equal(r.items.find((x) => x.id === 'a').state, 'completed');
  assert.equal(r.errors.length, 2);
});

t('applyOps does not mutate the saved plan (scenario isolation)', () => {
  const copy = JSON.parse(JSON.stringify(items));
  P.applyOps(items, [{ op: 'set_time', item: 'a', time: '12:00' }, { op: 'skip', item: 'c' }]);
  assert.deepEqual(items, copy);
});

t('switch op replaces the target but keeps position, time and role', () => {
  const alt = { id: 'x', kind: 'venue', targetId: 'v9', title: 'Cheap Lunch', pricePerPerson: 900, ...near(0.010) };
  const r = P.applyOps(items, [{ op: 'switch', item: 'c', alt: 'x' }], { lookupAlt: () => alt });
  const c = r.items.find((x) => x.id === 'c');
  assert.equal(c.title, 'Cheap Lunch');
  assert.equal(c.startTime, '13:00');
  assert.equal(c.role, 'flexible');
  assert.equal(P.planTotals(r.items).total, 2400);
});

t('comparePlans reports cost/stop deltas and dropped must-visits', () => {
  const after = P.applyOps(items, [{ op: 'remove', item: 'b', confirm_must_visit: true }]).items;
  const cmp = P.comparePlans(items, after, { budget: 5000 });
  assert.equal(cmp.costDelta, -1000);
  assert.equal(cmp.stopDelta, -1);
  assert.equal(cmp.droppedMustVisit.length, 1);
});

t('shiftOps moves every timed, unfinished stop and leaves completed ones', () => {
  const done = items.map((x) => (x.id === 'a' ? { ...x, state: 'completed' } : x));
  const ops = P.shiftOps(done, 60);
  assert.deepEqual(ops.map((o) => o.item), ['b', 'c', 'd']);
  assert.equal(ops[0].time, '12:00');
});

t('shiftOps drops changes that would cross midnight rather than wrap', () => {
  const late = [{ id: 'z', startTime: '23:30', state: 'upcoming' }];
  assert.equal(P.shiftOps(late, 60).length, 0);
});

t('budgetCapOps sacrifices optional/flexible first and never a must-visit', () => {
  const r = P.budgetCapOps(items, 1600);
  assert.ok(!r.ops.some((o) => o.item === 'b'));
  assert.equal(r.ops[0].item, 'c');   // flexible lunch before primary cafe (optional gelato has no price)
  assert.equal(r.fits, true);
});

t('budgetCapOps says honestly when the cap cannot be met', () => {
  const r = P.budgetCapOps(items, 500);
  assert.equal(r.fits, false);
  assert.ok(r.total >= 1000);   // the must-visit museum alone is 1000
});

t('switchImpact computes cost and straight-line travel deltas', () => {
  const alt = { title: 'Far lunch', pricePerPerson: 1000, ...near(0.05) };
  const s = P.switchImpact(items, 'c', alt);
  assert.equal(s.costDelta, -500);
  assert.ok(s.travelDeltaM > 0);
});

t('switchImpact gives null cost delta when either price is unknown', () => {
  const s = P.switchImpact(items, 'c', { title: 'Mystery', ...near(0.010) });
  assert.equal(s.costDelta, null);
});

t('stopBadges shows real state only, max three', () => {
  const b = P.stopBadges({ state: 'current', role: 'must_visit', customPlace: { name: 'x' } }, { altCount: 2, bookingStatus: 'confirmed' });
  assert.equal(b.length, 3);
  assert.deepEqual(b.map((x) => x.key), ['in_progress', 'booked', 'must_visit']);
  assert.equal(P.stopBadges({ state: 'upcoming', role: 'primary' }).length, 0);
});


t('placementOps inserts after an anchor and renumbers the day', () => {
  const ops = P.placementOps(items, 'b', { kind: 'venue', id: 'v1' });
  const add = ops.find((o) => o.op === 'add');
  assert.equal(add.sort, 20);
  assert.deepEqual(ops.filter((o) => o.op === 'move').map((o) => [o.item, o.sort]), [['c', 30], ['d', 40]]);
  const after = P.applyOps(items, ops, { lookupListing: () => ({ title: 'New' }) }).items;
  assert.deepEqual(P.orderPlan(after).map((x) => x.title), ['Cafe', 'Museum', 'New', 'Lunch', 'Gelato']);
});

t('placementOps with no anchor appends without moving anything', () => {
  const ops = P.placementOps(items, null, { kind: 'custom', place: { name: 'X' }, role: 'optional' });
  assert.equal(ops.length, 1);
  assert.equal(ops[0].sort, 40);
  assert.equal(ops[0].role, 'optional');
});

// The curator routes a stop-scoped ask by keyword. Read its live regexes from the edge
// function source (not a copy) so the quick options can't silently drift off them.
const curatorSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/coordination-ai-curator/index.ts'), 'utf8');
const routeRx = (name) => {
  const m = curatorSrc.match(new RegExp(`const ${name} = (\\/.+?\\/[a-z]*)\\.test\\(lcTrigger\\)`));
  if (!m) throw new Error(`curator regex "${name}" not found`);
  const lit = m[1]; const end = lit.lastIndexOf('/');
  return new RegExp(lit.slice(1, end), lit.slice(end + 1));
};
const ROUTES = { cheaper: routeRx('cheaper'), food: routeRx('food'), indoor: routeRx('indoor') };
const routesOf = (text) => Object.entries(ROUTES).filter(([, rx]) => rx.test(text.toLowerCase())).map(([k]) => k);

t('Ask Purday quick options each hit exactly their curator route', () => {
  const by = Object.fromEntries(P.ASK_OPTIONS.map((o) => [o.id, routesOf(o.text)]));
  assert.deepEqual(by, { cheaper: ['cheaper'], indoor: ['indoor'], food: ['food'], nearby: [] });
});

t('Ask Purday quick options never embed a stop name', () => {
  for (const o of P.ASK_OPTIONS) assert.match(o.text, /this stop$/);
});

const w = Math.max(...results.map((r) => r[1].length));
for (const [s, n, m] of results) console.log(`  ${s}  ${n.padEnd(w)}  ${m}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
