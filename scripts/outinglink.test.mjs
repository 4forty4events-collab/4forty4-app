// Outing links: what goes into the address, what comes back out, and what never goes in.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
let pass = 0, fail = 0; const results = [];
function t(name, fn) { try { fn(); pass++; results.push(['PASS', name, '']); } catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); } }
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const L = require(path.join(process.argv[2], 'lib/architect/outingLink.js'));
const A = '11111111-2222-4333-8444-555555555555', B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

t('params are plain strings, never an object', () => {
  const p = L.outingParams({ vibe: 'nightlife', budget: 2500, when: 'tonight', currency: 'DZD', market: 'DZ', who: 'friends', near: { lat: 36.7, lng: 3.05 } }, [{ kind: 'venue', id: A }, { kind: 'event', id: B }]);
  for (const v of Object.values(p)) assert.equal(typeof v, 'string');
  assert.equal(new URLSearchParams(p).toString().includes('object'), false);
});
t('a position never enters the address', () => {
  const p = L.outingParams({ vibe: 'foodie', budget: 1000, near: { lat: 36.7123, lng: 3.0456 } });
  const q = new URLSearchParams(p).toString();
  assert.equal(p.near, '1'); assert.equal(/36\.71|3\.04/.test(q), false);
});
t('round trip: same request and same stops', () => {
  const p = L.outingParams({ vibe: 'culture', budget: 5000, when: 'weekend', who: 'family', currency: 'DZD', market: 'DZ' }, [{ kind: 'venue', id: A }, { kind: 'event', id: B }]);
  const sp = L.specFromParams(Object.fromEntries(new URLSearchParams(new URLSearchParams(p).toString())));
  assert.equal(sp.vibe, 'culture'); assert.equal(sp.budget, 5000); assert.equal(sp.when, 'weekend'); assert.equal(sp.who, 'family');
  assert.deepEqual(sp.categories, ['culture', 'tourism']);
  assert.deepEqual(L.decodeStops(p.stops), [{ kind: 'venue', id: A }, { kind: 'event', id: B }]);
});
t('tampered or broken links fall back safely', () => {
  const sp = L.specFromParams({ vibe: '<script>', budget: '-9', when: 'never', who: 'x', cur: 'EUR', m: 'FR' });
  assert.equal(sp.vibe, 'surprise'); assert.equal(sp.budget, 2500); assert.equal(sp.when, 'tonight'); assert.equal(sp.who, null);
  assert.equal(sp.currency, 'DZD'); assert.equal(sp.market, 'DZ');
  assert.deepEqual(L.decodeStops("v.not-a-uuid,x.123,v.'; drop table"), []);
  assert.deepEqual(L.decodeStops(null), []);
});
t('near=1 restores only an in-memory position', () => {
  assert.equal(L.specFromParams({ near: '1' }).near, null);
  assert.deepEqual(L.specFromParams({ near: '1' }, { near: { lat: 1, lng: 2 } }).near, { lat: 1, lng: 2 });
  assert.equal(L.specFromParams({}, { near: { lat: 1, lng: 2 } }).near, null);
});
for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
