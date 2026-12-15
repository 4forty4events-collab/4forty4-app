// Image variants: derivative when one is verified, the untouched original otherwise.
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
const V = require(path.join(process.argv[2], 'lib/images/variants.js'));

const BASE = 'https://pub-df4dc318b10c45a7b70d95d32305f204.r2.dev';
const GOOGLE = `${BASE}/listings/google/0152762f-d053-471e-aa76-29bd82b2fc4c.jpg`;   // has derivatives
const UPLOAD = `${BASE}/listings/68622eb2-f940-49dd-9aeb-b7ebe38c6df6.jpg`;          // has derivatives
const NOT_WORTH = `${BASE}/listings/15c1a420-3380-4943-850c-eb20e7cd5e53.jpg`;      // derivative was not smaller
const UNKNOWN = `${BASE}/listings/google/ffffffff-ffff-4fff-8fff-ffffffffffff.jpg`; // never optimised

t('harvested photo -> w800 derivative', () => {
  assert.equal(V.imageVariant(GOOGLE, 'w800'), `${BASE}/derivatives/w800/listings/google/0152762f-d053-471e-aa76-29bd82b2fc4c.webp`);
});
t('upload photo -> w1600 derivative', () => {
  assert.equal(V.imageVariant(UPLOAD, 'w1600'), `${BASE}/derivatives/w1600/listings/68622eb2-f940-49dd-9aeb-b7ebe38c6df6.webp`);
});
t('default variant is w800', () => {
  assert.match(V.imageVariant(GOOGLE), /\/derivatives\/w800\//);
});
t('no derivative -> original untouched', () => {
  assert.equal(V.imageVariant(UNKNOWN, 'w800'), UNKNOWN);
});
t('derivative not worthwhile -> original kept', () => {
  assert.equal(V.imageVariant(NOT_WORTH, 'w800'), NOT_WORTH);
  assert.equal(V.imageVariant(NOT_WORTH, 'w1600'), NOT_WORTH);
});
t('non-R2 and odd inputs pass through', () => {
  for (const u of ['https://images.unsplash.com/photo-1.jpg', '', null, undefined, `${GOOGLE}?x=1`]) {
    assert.equal(V.imageVariant(u, 'w800'), u);
  }
});
t('sources: derivative first, original as fallback', () => {
  assert.deepEqual(V.imageSources(GOOGLE, 'w1600'), [V.imageVariant(GOOGLE, 'w1600'), GOOGLE]);
  assert.deepEqual(V.imageSources(UNKNOWN, 'w800'), [UNKNOWN]);
  assert.deepEqual(V.imageSources(null, 'w800'), []);
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
