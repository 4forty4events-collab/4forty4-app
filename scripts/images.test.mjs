// Image delivery: our R2 photos go through img.purday.app resizing; everything else is untouched.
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

const R2 = 'https://pub-df4dc318b10c45a7b70d95d32305f204.r2.dev';
const IMG = 'https://img.purday.app';
const P = '/listings/google/0152762f-d053-471e-aa76-29bd82b2fc4c.jpg';
const T = (w) => `${IMG}/cdn-cgi/image/width=${w},quality=75,format=auto${P}`;

t('card -> 400 px through img.purday.app', () => assert.equal(V.imageVariant(R2 + P, 'card'), T(400)));
t('a photo kept with the website is resized too, and falls back to itself', () => { const u = 'https://purday.app/photos/places/x.jpg'; assert.deepEqual(V.imageSources(u, 'card'), [`https://img.purday.app/cdn-cgi/image/width=400,quality=75,format=auto/${u}`, u]); });
t('hero -> 800 px', () => assert.equal(V.imageVariant(R2 + P, 'hero'), T(800)));
t('full -> 1600 px', () => assert.equal(V.imageVariant(R2 + P, 'full'), T(1600)));
t('default is card', () => assert.equal(V.imageVariant(R2 + P), T(400)));
t('legacy names: w800 = card, w1600 = hero', () => {
  assert.equal(V.imageVariant(R2 + P, 'w800'), T(400));
  assert.equal(V.imageVariant(R2 + P, 'w1600'), T(800));
});
t('a plain img.purday.app URL is resized too', () => assert.equal(V.imageVariant(IMG + P, 'hero'), T(800)));
t('an already-resized URL is never resized twice', () => assert.equal(V.imageVariant(T(400), 'full'), T(400)));
t('external and odd inputs pass through untouched', () => {
  for (const u of [
    'https://upload.wikimedia.org/wikipedia/commons/7/7f/x.jpg', // an original, not a thumbnail
    'https://hotelbestnight2.com/mymedia_mdj/2023/01/013A8998-2560x1707.jpg',
    'https://lh3.googleusercontent.com/places/abc=s1600',
    'https://pub-other.r2.dev/listings/x.jpg',
    '', null, undefined,
  ]) assert.equal(V.imageVariant(u, 'card'), u);
});
t('sources: resized first, r2.dev original as fallback', () => {
  assert.deepEqual(V.imageSources(R2 + P, 'hero'), [T(800), R2 + P]);
  assert.deepEqual(V.imageSources(IMG + P, 'card'), [T(400), R2 + P]);
});
t('a Commons thumbnail is asked for smaller, never larger, with itself as fallback', () => {
  const C = (w) => `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/x.jpg/${w}px-x.jpg?utm_source=commons.wikimedia.org`;
  assert.equal(V.imageVariant(C(1280), 'card'), C(500)); assert.equal(V.imageVariant(C(1280), 'hero'), C(960)); assert.equal(V.imageVariant(C(1280), 'full'), C(1280));
  assert.equal(V.imageVariant(C(330), 'card'), C(330)); assert.deepEqual(V.imageSources(C(1280), 'card'), [C(500), C(1280)]);
});
t('sources: external has only itself; empty has none', () => {
  assert.deepEqual(V.imageSources('https://example.com/a.jpg'), ['https://example.com/a.jpg']);
  assert.deepEqual(V.imageSources(null), []);
  assert.deepEqual(V.imageSources(T(400)), [T(400)]);
});

t('card fit: 360 px at 1x stays 400', () => assert.equal(V.imageVariant(R2 + P, 'card', { width: 360, dpr: 1 }), T(400)));
t('card fit: 280 px at 2x -> 600', () => assert.equal(V.imageVariant(R2 + P, 'card', { width: 280, dpr: 2 }), T(600)));
t('card fit: 358 px at 3x -> capped at 800', () => assert.equal(V.imageVariant(R2 + P, 'card', { width: 358, dpr: 3 }), T(800)));
t('card fit: small thumb at 3x stays 400', () => assert.equal(V.imageVariant(R2 + P, 'card', { width: 72, dpr: 3 }), T(400)));
t('fit never changes hero/full or external', () => {
  assert.equal(V.imageVariant(R2 + P, 'hero', { width: 390, dpr: 3 }), T(800));
  assert.equal(V.imageVariant(R2 + P, 'full', { width: 390, dpr: 3 }), T(1600));
  assert.equal(V.imageVariant('https://example.com/a.jpg', 'card', { width: 390, dpr: 3 }), 'https://example.com/a.jpg');
});
t('sources with fit keep the r2.dev fallback', () => assert.deepEqual(V.imageSources(R2 + P, 'card', { width: 358, dpr: 3 }), [T(800), R2 + P]));

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
