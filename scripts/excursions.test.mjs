import assert from 'node:assert/strict'; import path from 'node:path'; import { createRequire } from 'node:module';
const dir = process.argv[2]; const X = createRequire(path.join(dir, 'noop.js'))(path.join(dir, 'lib/events/excursions.js'));
const now = Date.parse('2026-12-29T09:00:00Z'); // a Tuesday
const e = (id, start, more = {}) => ({ id, market: 'DZ', title: id, status: 'scheduled', startTime: start, durationDays: 1, rawCategory: 'tourism', category: 'tourism', sourceUrl: 'https://x.dz', trip: {}, ...more });
const list = [e('sat', '2027-01-02T06:00:00Z', { destination: 'Tikjda', price: 2500, organiserId: 'o1', organiserName: 'Org', trip: { activities: ['hike', 'snow'], difficulty: 'easy', distance_km: 8, departure_place: 'Alger' } }),
  e('long', '2026-12-30T06:00:00Z', { durationDays: 5, destination: 'Taghit', price: null }), e('sun', '2027-01-03T06:00:00Z', { status: 'sold_out', price: 9000 }), e('later', '2027-02-10T06:00:00Z', { status: 'cancelled' }),
  e('concert', '2027-01-01T18:00:00Z', { rawCategory: 'music_event' }), e('past', '2026-12-20T06:00:00Z')];
const ids = (f) => X.filterExcursions(list, { ...X.EMPTY, ...f }, now).map((x) => x.id);
assert.deepEqual(ids({}), ['sat', 'long', 'sun', 'later'], 'a concert is not an outing, a past one is gone'); assert.deepEqual(ids({ when: 'weekend' }), ['sat', 'long']);
assert.deepEqual(ids({ when: '30' }), ['sat', 'long', 'sun']); assert.deepEqual(ids({ budget: 3000 }), ['sat'], 'an unstated price is not a cheap one'); assert.deepEqual(ids({ length: 'more' }), ['long']);
assert.deepEqual(ids({ open: true }), ['sat', 'long']); assert.deepEqual(ids({ activity: 'snow', difficulty: 'easy', distance: 10, organiser: 'o1', place: 'Tikjda' }), ['sat']);
assert.deepEqual(X.optionsFor(list, X.EMPTY, 'budget', [2000, 3000, 10000], now), [{ value: 3000, n: 1 }, { value: 10000, n: 2 }]);
const c = X.choices(list, now); assert.deepEqual(c.activity, ['hike', 'snow']); assert.equal(c.names.get('o1'), 'Org');
assert.deepEqual(X.notStated(list[0]), ['return', 'included', 'places']); assert.ok(X.notStated(list[1]).includes('price') && !X.notStated(list[1]).includes('return'));
assert.equal(X.standing({ sourceKind: 'organiser', sourceUrl: 'https://www.instagram.com/p/x/' }), 'post'); assert.equal(X.standing({ sourceKind: 'listing', sourceUrl: 'https://l.dz' }), 'other');
console.log('excursions: all passed');
