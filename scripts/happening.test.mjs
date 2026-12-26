import assert from 'node:assert/strict'; import path from 'node:path'; import { createRequire } from 'node:module';
const dir = process.argv[2]; const { happening } = createRequire(path.join(dir, 'noop.js'))(path.join(dir, 'lib/events/happening.js'));
const now = Date.parse('2026-12-29T18:00:00Z'); const e = (id, start, more = {}) => ({ id, title: id, market: 'DZ', status: 'scheduled', startTime: start, durationDays: 1, rawCategory: 'music_event', category: 'entertainment', trip: {}, sourceUrl: 'https://x', createdAt: '2026-12-01T00:00:00Z', ...more });
const list = [e('live', '2026-12-29T17:00:00Z', { endTime: '2026-12-29T21:00:00Z' }), e('ended', '2026-12-29T10:00:00Z', { endTime: '2026-12-29T12:00:00Z' }), e('off', '2026-12-30T18:00:00Z', { status: 'cancelled' }), e('unsure', '2026-12-30T18:00:00Z', { sourceMisses: 3 }),
  e('full', '2026-12-31T18:00:00Z', { status: 'sold_out' }), e('Concert', '2026-12-31T19:00:00Z'), e('Hike', '2027-01-02T06:00:00Z', { rawCategory: 'tourism', destination: 'Chréa' }), { ...e('Hike', '2027-01-09T06:00:00Z', { rawCategory: 'tourism', destination: 'Chréa' }), id: 'hike2' },
  e('left', '2026-12-28T06:00:00Z', { rawCategory: 'tourism', destination: 'Djanet', durationDays: 5 }), e('New far', '2027-02-20T18:00:00Z', { createdAt: '2026-12-29T09:00:00Z' })];
const r = Object.fromEntries(happening(list, { now }).map((s) => [s.key, s.items.map((x) => x.id)]));
assert.deepEqual(r, { now: ['live'], week: ['Concert'], trips: ['Hike'], added: ['New far'] }, JSON.stringify(r));
assert.deepEqual(happening([], { now }), []); const all = happening(list, { now }).flatMap((s) => s.items.map((x) => x.id)); assert.equal(new Set(all).size, all.length);
console.log('happening: all passed');
