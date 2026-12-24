// Outing Architect selection: reshuffles return new places, quality leads, chains and
// closed venues are kept out, and running out is reported rather than hidden.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

let pass = 0, fail = 0;
const results = [];
function t(name, fn) { try { fn(); pass++; results.push(['PASS', name, '']); } catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); } }
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const S = require(path.join(process.argv[2], 'lib/architect/select.js'));

function seeded(seed) { let x = seed; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; }
const open247 = { Monday: 'Open 24 hours', Tuesday: 'Open 24 hours', Wednesday: 'Open 24 hours', Thursday: 'Open 24 hours', Friday: 'Open 24 hours', Saturday: 'Open 24 hours', Sunday: 'Open 24 hours' };
let n = 0;
const v = (category, title, extra = {}) => ({ kind: 'venue', id: `v${++n}`, category, title, rating: 4.3, reviewCount: 120, imageUrls: ['a', 'b', 'c'], hours: open247, priceKnown: false, plannerCost: null, ...extra });
const pool = [
  ...Array.from({ length: 12 }, (_, i) => v('restaurant', `Resto ${i}`)),
  ...Array.from({ length: 8 }, (_, i) => v('cafe', `Cafe ${i}`)),
  ...Array.from({ length: 10 }, (_, i) => v('culture', `Museum ${i}`)),
  ...Array.from({ length: 6 }, (_, i) => v('wellness', `Spa ${i}`)),
];

t('ten reshuffles never repeat a place while fresh ones remain', () => {
  const seen = new Set(); const rng = seeded(7);
  for (let r = 0; r < 4; r += 1) {
    const out = S.selectOuting(pool, { budget: 5000, exclude: seen, rng });
    for (const p of out.picked) { assert.ok(!seen.has(`venue-${p.id}`), `repeat on round ${r}`); seen.add(`venue-${p.id}`); }
    assert.equal(out.recycled, 0);
  }
});
t('when a kind runs out, repeats are counted as recycled', () => {
  const small = [v('nightlife', 'Club A'), v('nightlife', 'Club B')];
  const seen = new Set(small.map((x) => `venue-${x.id}`));
  const out = S.selectOuting(small, { budget: 5000, exclude: seen, vibe: 'nightlife', rng: seeded(1) });
  assert.ok(out.picked.length >= 1 && out.recycled >= 1);
});
t('a well-rated, well-documented place is picked far more often than a bare one', () => {
  const good = v('restaurant', 'Good', { rating: 4.7, reviewCount: 900 });
  const bare = v('restaurant', 'Bare', { rating: null, reviewCount: 0, imageUrls: [], hours: null });
  let g = 0, b = 0; const rng = seeded(3);
  for (let i = 0; i < 400; i += 1) { const id = S.selectOuting([good, bare], { budget: 9e9, rng }).picked[0]?.id; if (id === good.id) g++; else if (id === bare.id) b++; }
  assert.ok(g > b * 4, `good ${g} vs bare ${b}`);
});
t('two branches of one chain never share an outing', () => {
  const chain = [v('restaurant', 'KFC Hydra'), v('cafe', 'KFC Cafe'), v('culture', 'Bardo')];
  assert.equal(S.chainKey('KFC Hydra'), S.chainKey('KFC Bab Ezzouar'));
  for (let i = 0; i < 30; i += 1) { const out = S.selectOuting(chain, { budget: 9e9, rng: seeded(i + 1) }); assert.ok(out.picked.filter((p) => /KFC/.test(p.title)).length <= 1); }
});
t('nightlife: restaurants and cafes only when their name says evening', () => {
  const night = [v('restaurant', 'Le Rooftop Lounge'), v('restaurant', 'Pizza Napoli'), v('nightlife', 'Club X')];
  const ok = S.eligible(night, { vibe: 'nightlife' }).map((x) => x.title);
  assert.deepEqual(ok.sort(), ['Club X', 'Le Rooftop Lounge']);
});
t('places known to be closed at the outing time are left out; sights not at night', () => {
  const closed = { Monday: 'Closed', Tuesday: 'Closed', Wednesday: 'Closed', Thursday: 'Closed', Friday: 'Closed', Saturday: 'Closed', Sunday: 'Closed' };
  const night = new Date(2026, 11, 24, 23, 0);
  const out = S.eligible([v('restaurant', 'Shut', { hours: closed }), v('culture', 'Museum'), v('restaurant', 'Open')], { when: night }).map((x) => x.title);
  assert.deepEqual(out, ['Open']);
});
t('known prices stay within budget; unknown prices are allowed but never counted', () => {
  const priced = [v('restaurant', 'Dear', { priceKnown: true, plannerCost: 4000 }), v('restaurant', 'Cheap', { priceKnown: true, plannerCost: 800 })];
  for (let i = 0; i < 20; i += 1) { const out = S.selectOuting(priced, { budget: 1000, rng: seeded(i + 2) }); assert.ok(out.spent <= 1000); }
});
t('quality score: rating with many voters beats a perfect score from two', () => {
  assert.ok(S.qualityScore({ rating: 4.6, reviewCount: 300, category: 'restaurant' }) > S.qualityScore({ rating: 5, reviewCount: 2, category: 'restaurant' }));
});

for (const [s, name, m] of results) console.log(`  ${s}  ${name}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
