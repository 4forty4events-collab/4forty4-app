// Event statuses: nothing is LIVE, scarce or new unless the data says so.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.join(process.argv[2], 'noop.js'));
const { eventStatus, isJustAdded, dropStatus, eventDateParts } = require(path.join(process.argv[2], 'lib/events/status.js'));
let pass = 0, fail = 0;
const t = (n, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', n, e.message.split('\n')[0]); } };
const now = Date.parse('2026-12-21T19:00:00Z'); // 20:00 in Algiers
const at = (h) => new Date(now + h * 3600e3).toISOString();
const ev = (s, e, x = {}) => ({ market: 'DZ', startTime: at(s), endTime: e == null ? null : at(e), ...x });
const id = (e) => eventStatus(e, now)?.id;

t('running with a known end is live', () => assert.equal(id(ev(-1, 2)), 'live'));
t('running without an end is never called live', () => assert.equal(id(ev(-1)), 'started'));
t('past its end is ended', () => assert.equal(id(ev(-3, -1)), 'ended'));
t('no end, started 13 h ago is ended', () => assert.equal(id(ev(-13)), 'ended'));
t('within three hours is soon, with real minutes', () => assert.deepEqual(eventStatus(ev(0.5, 3), now), { id: 'soon', mins: 30 }));
t('later today', () => assert.equal(id(ev(3.5, 5)), 'today'));
t('after midnight in Algiers is tomorrow, though still today in UTC', () => assert.deepEqual(eventStatus(ev(4.5, 6), now), { id: 'upcoming', days: 1 }));
t('cancelled wins over live', () => assert.equal(id(ev(-1, 2, { status: 'cancelled' })), 'cancelled'));
t('no start time, no status', () => assert.equal(eventStatus({ market: 'DZ' }, now), null));
t('just added: recent and still to come', () => { assert.equal(isJustAdded(ev(9, 10, { createdAt: at(-20) }), now), true); assert.equal(isJustAdded(ev(9, 10, { createdAt: at(-90) }), now), false); assert.equal(isJustAdded(ev(-1, 1, { createdAt: at(-2) }), now), false); assert.equal(isJustAdded(ev(9, 10), now), false); });
const drop = (c, x = {}) => ({ allocation: 44, claimedCount: c, dropAt: at(-1), endsAt: at(9), status: 'live', ...x });
t('drop: 18 of 44 is not scarce', () => assert.deepEqual(dropStatus(drop(18), now), { id: 'exclusive', left: 26 }));
t('drop: few left only at 20% or less', () => { assert.equal(dropStatus(drop(35), now).id, 'exclusive'); assert.deepEqual(dropStatus(drop(36), now), { id: 'fewLeft', left: 8 }); });
t('drop: full is sold out', () => assert.equal(dropStatus(drop(44), now).id, 'soldOut'));
t('drop: ran out of time is ended, not sold out', () => assert.equal(dropStatus(drop(18, { endsAt: at(-1) }), now).id, 'ended'));
t('date slab uses Algiers time', () => { const p = eventDateParts('2026-12-21T23:30:00Z', 'DZ'); assert.equal(p.day, '22'); assert.equal(p.time, '00:30'); });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
