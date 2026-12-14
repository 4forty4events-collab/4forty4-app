// Merch payment rules: a buyer is only ever shown payment details an admin really entered.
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
const { configuredPayment, isPlaceholderValue, PAYMENT } = require(path.join(process.argv[2], 'components/merch/paymentConfig.js'));

t('nothing saved → not configured', () => {
  assert.equal(configuredPayment('CCP', undefined), null);
  assert.equal(configuredPayment('EcoCash', { lines: [] }), null);
});
t('the old sample CCP row (what production holds today) is not configured', () => {
  const saved = { lines: [['Compte', '0012345678 clé 09'], ['Nom', 'TOZVINZWISISA · 4Forty4'], ['RIP', '007 99999 0012345678 09']] };
  assert.equal(configuredPayment('CCP', saved), null);
});
t('one sample value among real ones still blocks the method', () => {
  const saved = { lines: [['Number', '+263 77 123 4567'], ['Merchant code', '12345']] };
  assert.equal(configuredPayment('EcoCash', saved), null);
});
t('required field missing → not configured', () => {
  assert.equal(configuredPayment('CCP', { lines: [['Compte', '1234567890 clé 11'], ['Nom', 'Shop']] }), null);
});
t('real details → configured, blanks dropped, values trimmed, note kept', () => {
  const p = configuredPayment('EcoCash', { lines: [['Number', ' +263 77 123 4567 '], ['Name', ''], ['Merchant code', '98765']], note: 'Pay then SMS us' });
  assert.ok(p);
  assert.deepEqual(p.lines, [['Number', '+263 77 123 4567'], ['Merchant code', '98765']]);
  assert.equal(p.note, 'Pay then SMS us');
  assert.equal(p.label, PAYMENT.EcoCash.label);
});
t('saved note absent → catalog note', () => {
  const p = configuredPayment('CCP', { lines: [['RIP', '00799999 1111111111 22']] });
  assert.equal(p.note, PAYMENT.CCP.note);
});
t('unknown method → null', () => {
  assert.equal(configuredPayment('Visa', { lines: [['x', 'y']] }), null);
});
t('placeholder detection ignores surrounding spaces only', () => {
  assert.equal(isPlaceholderValue(' 12345 '), true);
  assert.equal(isPlaceholderValue('123456'), false);
});
t('no sample values remain in the shipped catalog', () => {
  assert.ok(!JSON.stringify(PAYMENT).match(/\d{5,}/), 'catalog carries account-like digits');
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
