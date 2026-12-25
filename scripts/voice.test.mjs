// Voice notes: the pure parts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const { clock, toBars, nextSpeed, dragIntent, BARS } = require(path.join(process.argv[2], 'lib/voice/format.js'));
let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', n, e.message.split('\n')[0]); } };
t('clock', () => assert.deepEqual([0, 900, 61000, 300000].map(clock), ['0:00', '0:01', '1:01', '5:00']));
t('silence draws flat, not a made-up wave', () => { assert.ok(toBars(Array(200).fill(0.001)).every((b) => b === 0)); assert.equal(toBars([]).length, BARS); });
t('bars follow the loud part', () => { const b = toBars([...Array(100).fill(0.05), ...Array(100).fill(0.5)]); assert.equal(b.length, BARS); assert.ok(b[2] <= 10 && b[BARS - 2] === 100); });
t('bars are whole numbers from 0 to 100, even with few samples', () => { const b = toBars([0.2, 0.9, 0.4]); assert.equal(b.length, BARS); assert.ok(b.every((x) => Number.isInteger(x) && x >= 0 && x <= 100)); });
t('speed cycles 1, 1.5, 2, 1', () => assert.deepEqual([1, 1.5, 2].map(nextSpeed), [1.5, 2, 1]));
t('slide far enough cancels, up locks, a wobble does nothing', () => { assert.equal(dragIntent(100, 10), 'cancel'); assert.equal(dragIntent(10, 80), 'lock'); assert.equal(dragIntent(30, 30), null); });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
