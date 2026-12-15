// Outing money: shares, balances, settle-up. Integer minor units; totals must reconcile.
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
const X = require(path.join(process.argv[2], 'lib/coordination/expenses.js'));
const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);

t('equal split, exact', () => {
  const s = X.shares(3000, ['a', 'b', 'c']);
  assert.deepEqual([...s.values()], [1000, 1000, 1000]);
});
t('leftover units go one each to the first people, total reconciles', () => {
  const s = X.shares(1000, ['a', 'b', 'c']);
  assert.deepEqual([...s.entries()], [['a', 334], ['b', 333], ['c', 333]]);
  assert.equal(sum(s), 1000);
});
t('duplicates in the split count once; empty split or zero amount → no shares', () => {
  assert.deepEqual([...X.shares(100, ['a', 'a', 'b']).values()], [50, 50]);
  assert.equal(X.shares(100, []).size, 0);
  assert.equal(X.shares(0, ['a']).size, 0);
});
t('balances: payer is owed, others owe; nets sum to zero', () => {
  const rows = X.balances([{ paidBy: 'a', amountMinor: 9000, splitAmong: ['a', 'b', 'c'] }]);
  const by = Object.fromEntries(rows.map((r) => [r.userId, r.netMinor]));
  assert.deepEqual(by, { a: 6000, b: -3000, c: -3000 });
  assert.equal(rows.reduce((s, r) => s + r.netMinor, 0), 0);
});
t('payer not in the split owes nothing for it', () => {
  const rows = X.balances([{ paidBy: 'a', amountMinor: 2000, splitAmong: ['b', 'c'] }]);
  const by = Object.fromEntries(rows.map((r) => [r.userId, r.netMinor]));
  assert.deepEqual(by, { a: 2000, b: -1000, c: -1000 });
});
t('settle-up: fewest transfers, everyone ends at zero', () => {
  const ex = [
    { paidBy: 'a', amountMinor: 12000, splitAmong: ['a', 'b', 'c', 'd'] },
    { paidBy: 'b', amountMinor: 4000, splitAmong: ['a', 'b', 'c', 'd'] },
    { paidBy: 'c', amountMinor: 1001, splitAmong: ['c', 'd'] },
  ];
  const rows = X.balances(ex);
  const tr = X.settleUp(rows);
  const net = new Map(rows.map((r) => [r.userId, r.netMinor]));
  for (const x of tr) { net.set(x.from, net.get(x.from) + x.amountMinor); net.set(x.to, net.get(x.to) - x.amountMinor); }
  assert.ok([...net.values()].every((v) => v === 0), 'all settled');
  assert.ok(tr.length <= rows.length - 1, 'at most n-1 transfers');
  assert.ok(tr.every((x) => x.amountMinor > 0 && Number.isInteger(x.amountMinor)));
});
t('already even → no transfers', () => {
  const rows = X.balances([{ paidBy: 'a', amountMinor: 500, splitAmong: ['a'] }]);
  assert.deepEqual(X.settleUp(rows), []);
});
t('total and normalize', () => {
  assert.equal(X.totalMinor([{ amountMinor: 5 }, { amountMinor: 7 }]), 12);
  const n = X.normalizeExpense({ id: '1', trip_id: 't', title: 'Taxi', amount_minor: '1500', currency: 'DZD', paid_by: 'a', split_among: ['a', 'b'], created_by: 'a', created_at: 'x' });
  assert.equal(n.amountMinor, 1500);
  assert.deepEqual(n.splitAmong, ['a', 'b']);
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
