import assert from 'node:assert/strict';
import { duration, outcome, grid } from '../lib/calls/format.js';
assert.equal(duration(65), '1:05'); assert.equal(duration(3725), '1:02:05'); assert.equal(duration(-3), '0:00');
const c = { mine: false, answeredAt: null, endedAt: '2026-01-01T10:01:00Z', myState: 'invited', endReason: 'unanswered' };
assert.equal(outcome(c).key, 'missed'); assert.equal(outcome({ ...c, myState: 'declined' }).key, 'youDeclined');
assert.equal(outcome({ ...c, mine: true, myState: 'left' }).key, 'noAnswer'); assert.equal(outcome({ ...c, mine: true, myState: 'left', endReason: 'declined' }).key, 'wasDeclined');
assert.deepEqual(outcome({ ...c, answeredAt: '2026-01-01T10:00:00Z', myState: 'left' }), { key: 'incoming', secs: 60 });
// a group call others answered but I never did is still missed for me
assert.equal(outcome({ ...c, answeredAt: '2026-01-01T10:00:00Z' }).key, 'missed');
assert.deepEqual(grid(1, 390, 600), { cols: 1, rows: 1 }); assert.equal(grid(2, 390, 700).cols, 1); assert.equal(grid(2, 1400, 700).cols, 2); assert.equal(grid(4, 1400, 800).cols, 2);
console.log('calls: all passed');
