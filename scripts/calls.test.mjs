import assert from 'node:assert/strict';
import { duration, outcome, grid } from '../lib/calls/format.js';
import { stageOf } from '../lib/calls/stage.js';
import { timing } from '../lib/calls/timing.js';
assert.equal(duration(65), '1:05'); assert.equal(duration(3725), '1:02:05'); assert.equal(duration(-3), '0:00');
const c = { mine: false, answeredAt: null, endedAt: '2026-01-01T10:01:00Z', myState: 'invited', endReason: 'unanswered' };
assert.equal(outcome(c).key, 'missed'); assert.equal(outcome({ ...c, myState: 'declined' }).key, 'youDeclined');
assert.equal(outcome({ ...c, mine: true, myState: 'left' }).key, 'noAnswer'); assert.equal(outcome({ ...c, mine: true, myState: 'left', endReason: 'declined' }).key, 'wasDeclined');
assert.deepEqual(outcome({ ...c, answeredAt: '2026-01-01T09:59:50Z', connectedAt: '2026-01-01T10:00:00Z', myState: 'left' }), { key: 'incoming', secs: 60 });
assert.equal(outcome({ ...c, answeredAt: '2026-01-01T10:00:00Z', myState: 'left' }).key, 'notConnected');
// What the screen may say
const s = { phase: 'in', kind: 'direct', mine: true, status: 'active', others: 0, joined: 1, heard: false, ever: false, shaky: false };
assert.equal(stageOf({ ...s, mine: false }), 'connecting'); // I answered and nobody is in the room
assert.equal(stageOf({ ...s, others: 1 }), 'connecting');   // they're in, no sound yet
assert.equal(stageOf({ ...s, others: 1, heard: true, ever: true }), 'live');
assert.equal(stageOf({ ...s, status: 'ringing', joined: 0 }), 'ringing'); assert.equal(stageOf({ ...s, status: 'ringing', joined: 0, phase: 'joining' }), 'ringing');
assert.equal(stageOf({ ...s, status: 'ringing', others: 1 }), 'connecting'); // answered: the room knows before the database event
assert.equal(stageOf({ ...s, phase: 'joining', mine: false }), 'connecting'); assert.equal(stageOf({ ...s, phase: 'mic', mine: false, answering: true }), 'answering');
assert.equal(stageOf({ ...s, ever: true }), 'reconnecting'); assert.equal(stageOf({ ...s, others: 1, heard: true, ever: true, shaky: true }), 'reconnecting'); assert.equal(stageOf({ ...s, shaky: true }), 'connecting');
assert.equal(stageOf({ ...s, kind: 'group', joined: 0 }), 'alone'); assert.equal(stageOf({ ...s, kind: 'outing', joined: 2 }), 'connecting'); assert.equal(stageOf({ ...s, kind: 'group', joined: 0, ever: true }), 'alone');
assert.equal(stageOf({ ...s, phase: 'failed', heard: true, ever: true }), 'failed');
// Anonymous timings: nothing but these fields
const tm = timing({ role: 'start', kind: 'direct', video: false, retries: 1, library: 10, mic: 200, token: 900.4, livekit: 700, audio: 300 }, 'connected', 'done', 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2) CriOS/143');
assert.deepEqual(tm, { role: 'start', outcome: 'connected', stage: 'done', group: false, video: false, device: 'iphone', retries: 1, library: 10, mic: 200, token: 900, livekit: 700, audio: 300, total: 2110 });
assert.equal(timing({ role: 'answer', kind: 'group', mic: 5 }, 'failed', 'token', 'Windows').total, null);
// a group call others answered but I never did is still missed for me
assert.equal(outcome({ ...c, answeredAt: '2026-01-01T10:00:00Z' }).key, 'missed');
assert.deepEqual(grid(1, 390, 600), { cols: 1, rows: 1 }); assert.equal(grid(2, 390, 700).cols, 1); assert.equal(grid(2, 1400, 700).cols, 2); assert.equal(grid(4, 1400, 800).cols, 2);
console.log('calls: all passed');
