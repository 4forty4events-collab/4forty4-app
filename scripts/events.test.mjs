// Event statuses: nothing is LIVE, scarce or new unless the data says so.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.join(process.argv[2], 'noop.js'));
const { eventStatus, isJustAdded, dropStatus, eventDateParts, eventPlace, eventWhere } = require(path.join(process.argv[2], 'lib/events/status.js'));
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
// JSON-LD ingestion: only what the page states.
const { extractEvents, parseStart } = require(path.join(process.argv[2], 'lib/events/jsonld.js'));
const page = (o) => `<html><script type="application/ld+json">${JSON.stringify(o)}</script></html>`;
const E = (x) => ({ '@context': 'https://schema.org', '@type': 'MusicEvent', name: 'Soirée chaâbi', startDate: '2026-12-22T20:30', ...x });
t('jsonld: local time without offset is Algiers time', () => assert.equal(parseStart('2026-12-22T20:30', 'DZ'), '2026-12-22T19:30:00.000Z'));
t('jsonld: explicit offset respected', () => assert.equal(parseStart('2026-12-22T20:30:00+02:00'), '2026-12-22T18:30:00.000Z'));
t('jsonld: a date without a time is not listed', () => assert.equal(extractEvents(page(E({ startDate: '2026-12-22' })), { now }).length, 0));
t('jsonld: future event kept with its source url', () => { const [e] = extractEvents(page(E({ url: 'https://x.dz/e/1' })), { now }); assert.equal(e.title, 'Soirée chaâbi'); assert.equal(e.sourceUrl, 'https://x.dz/e/1'); assert.equal(e.status, 'scheduled'); });
t('jsonld: page url used when the event has none', () => assert.equal(extractEvents(page(E()), { now, pageUrl: 'https://x.dz/agenda' })[0].sourceUrl, 'https://x.dz/agenda'));
t('jsonld: past event dropped', () => assert.equal(extractEvents(page(E({ startDate: '2026-12-20T20:00' })), { now }).length, 0));
t('jsonld: cancelled carried, not hidden', () => assert.equal(extractEvents(page(E({ eventStatus: 'https://schema.org/EventCancelled' })), { now })[0].status, 'cancelled'));
t('jsonld: price only from a numeric offer', () => { const [a] = extractEvents(page(E({ offers: { price: '1500', priceCurrency: 'DZD' } })), { now }); assert.equal(a.price, 1500); assert.equal(a.currency, 'DZD'); const [b] = extractEvents(page(E({ offers: { price: 'sur place' } })), { now }); assert.equal(b.price, null); });
t('jsonld: @graph and duplicates', () => assert.equal(extractEvents(page({ '@graph': [E(), E(), { '@type': 'Organization', name: 'x' }] }), { now, pageUrl: 'u' }).length, 1));
t('jsonld: broken block ignored', () => assert.equal(extractEvents('<script type="application/ld+json">{oops</script>', { now }).length, 0));
t('jsonld: end before start is dropped, start kept', () => assert.equal(extractEvents(page(E({ endDate: '2026-12-22T19:00' })), { now })[0].endTime, null));
t('jsonld: sold out only when every offer says so', () => { const so = { price: 9, availability: 'https://schema.org/SoldOut' }; const ok = { price: 9, availability: 'https://schema.org/InStock' }; assert.equal(extractEvents(page(E({ offers: so })), { now })[0].soldOut, true); assert.equal(extractEvents(page(E({ offers: [so, ok] })), { now })[0].soldOut, false); assert.equal(extractEvents(page(E()), { now })[0].soldOut, false); });
t('jsonld: locality is the town the page names, not assumed', () => { assert.equal(extractEvents(page(E({ location: { '@type': 'Place', name: 'Tamanrasset  ' } })), { now })[0].locality, 'Tamanrasset'); assert.equal(extractEvents(page(E({ location: { name: 'Salle Ibn Zeydoun', address: { addressLocality: 'Alger' } } })), { now })[0].locality, 'Alger'); assert.equal(extractEvents(page(E()), { now })[0].locality, null); });
const tt = (k, v) => ({ 'place.tripWhere': `${v.city} · with ${v.venue}`, 'place.withOrganiser': `with ${v.venue}` })[k];
t('place: a one-day event keeps its venue and distance', () => { assert.deepEqual(eventPlace({ durationDays: 1, venueName: 'Opéra' }), { trip: false, destination: null, organiser: 'Opéra', showDistance: true }); assert.equal(eventWhere({ venueName: 'Opéra' }, tt), 'Opéra'); });
t('place: an ingested trip shows the stated town and the organiser, never a distance', () => { const ev = { durationDays: 8, venueName: 'Nboujiw', eventCity: 'Tamanrasset', sourceUrl: 'https://nboujiw.com/x' }; assert.equal(eventPlace(ev).showDistance, false); assert.equal(eventWhere(ev, tt), 'Tamanrasset · with Nboujiw'); });
t('place: a hand-entered trip does not claim the default city', () => assert.equal(eventWhere({ durationDays: 3, venueName: 'Club', eventCity: 'Algiers' }, tt), 'with Club'));
t('place: a festival over several days stays where it is, with its town', () => { const f = { durationDays: 4, rawCategory: 'festival', venueName: 'Palais Nour', eventCity: 'Oran', sourceUrl: 'https://a.dz/1' }; assert.equal(eventPlace(f).trip, false); assert.equal(eventWhere(f, tt), 'Palais Nour · Oran'); assert.equal(eventWhere({ ...f, venueName: 'Salle Nour, Oran' }, tt), 'Salle Nour, Oran'); assert.equal(eventWhere({ ...f, sourceUrl: null, durationDays: 1 }, tt), 'Palais Nour', 'a default town is not a claim'); });
t('coming up: near and soon first, long runs last, never six of the same, nothing cancelled or doubtful', () => {
  const { comingUp } = require(path.join(process.argv[2], 'lib/events/comingUp.js')); const D = 864e5; const at = Date.parse('2026-12-26T10:00:00Z');
  const E2 = (id2, d, days, city, cat = 'culture', o = {}) => ({ id: id2, market: 'DZ', startTime: new Date(at + d * D).toISOString(), endTime: days > 1 ? new Date(at + (d + days) * D).toISOString() : null, durationDays: days, eventCity: city, sourceUrl: 'x', rawCategory: cat, status: 'scheduled', ...o });
  const list = [E2('expo', -40, 60, 'Algiers', 'festival'), E2('later', 20, 1, 'Algiers'), E2('oran', 1, 1, 'Oran'), E2('alger', 4, 1, 'Algiers'), E2('off', 1, 1, 'Algiers', 'culture', { status: 'cancelled' }), E2('gone', 1, 1, 'Algiers', 'culture', { sourceMisses: 3 }), E2('past', -9, 1, 'Algiers')];
  assert.deepEqual(comingUp(list, { home: 'Algiers', now: at }).map((e) => e.id), ['alger', 'oran', 'later', 'expo']);
  assert.equal(comingUp([1, 2, 3, 4].map((n) => E2(`t${n}`, n, 5, 'Taghit', 'tourism')), { home: 'Algiers', now: at }).length, 2);
});
t('sold out from the source shows until the event ends', () => { assert.equal(id(ev(5, 9, { status: 'sold_out' })), 'soldOut'); assert.equal(id(ev(-5, -1, { status: 'sold_out' })), 'ended'); });
t('jsonld: a page whose text contradicts its start time is flagged', () => { const J = require(path.join(process.argv[2], 'lib/events/jsonld.js')); assert.deepEqual(J.statedStartTimes("Jour 1 : Départ d'Alger à 23h, accueil"), ['23:00']); assert.deepEqual(J.statedStartTimes("départ vers l'aéroport - Jour 08 : Arrivée"), []); assert.deepEqual(J.startConflict({ startTime: '2026-12-31T21:00:00Z', description: "Départ d'Alger à 23h" }), { stated: ['23:00'], structured: '22:00' }); assert.equal(J.startConflict({ startTime: '2026-12-31T22:00:00Z', description: "Départ à 23h00" }), null); assert.equal(J.startConflict({ startTime: '2026-12-31T22:00:00Z', description: 'Concert de chaâbi' }), null); });
// Lifecycle: an event stays findable for as long as it runs.
const S = require(path.join(process.argv[2], 'lib/events/status.js')); const F = require(path.join(process.argv[2], 'lib/events/form.js'));
t('3-day trip on its second day is ongoing, with the right day', () => { const s = eventStatus(ev(-26, null, { durationDays: 3 }), now); assert.equal(s.id, 'ongoing'); assert.equal(s.day, 2); assert.equal(s.days, 3); });
t('3-day trip is over only after its last day', () => { assert.equal(id(ev(-60, null, { durationDays: 3 })), 'ongoing'); assert.equal(id(ev(-90, null, { durationDays: 3 })), 'ended'); });
t('date without a time: today all day, never "started" at midnight', () => { const e = { market: 'DZ', startTime: '2026-12-20T23:00:00Z', startTimeKnown: false }; assert.equal(id(e), 'today'); assert.equal(S.eventBucket(e, now), 'today'); assert.ok(!S.eventWhen(e, 'en-GB').includes('00:00')); });
t('a night past midnight is one day, not two', () => assert.equal(S.eventDays(ev(-1, 6)), 1));
t('undated events are in no public bucket and say why', () => { assert.equal(S.eventBucket({ market: 'DZ' }, now), null); assert.equal(S.hiddenReason({ market: 'DZ' }, now), 'noDate'); });
t('cancelled is never on now', () => assert.notEqual(S.eventBucket(ev(-1, 2, { status: 'cancelled' }), now), 'now'));
const form = (x) => ({ date: '2026-12-25', time: '', endDate: '', endTime: '', durationDays: 1, market: 'DZ', ...x });
t('form: missing, impossible and past dates are refused', () => { assert.equal(F.eventFormProblem(form({ date: '' }), now).k, 'noDate'); assert.equal(F.eventFormProblem(form({ date: '2026-02-30' }), now).k, 'badDate'); assert.equal(F.eventFormProblem(form({ date: '2025-12-25' }), now).k, 'past'); assert.equal(F.eventFormProblem(form({ endDate: '2026-12-24' }), now).k, 'endBefore'); assert.equal(F.eventFormProblem(form(), now), null); });
t('form: today with no time can still be published', () => assert.equal(F.eventFormProblem(form({ date: '2026-12-21' }), now), null));
t('form: 22:00 to 02:00 ends the next day', () => assert.deepEqual(F.eventTimes(form({ time: '22:00', endTime: '02:00' })), { startTime: '2026-12-25T21:00:00.000Z', endTime: '2026-12-26T01:00:00.000Z', startTimeKnown: true, durationDays: 1 }));
t('form: range of days, and saving again changes nothing', () => { const v = F.eventTimes(form({ endDate: '2026-12-27' })); assert.equal(v.durationDays, 3); const back = F.formEnd({ ...v, market: 'DZ' }); assert.deepEqual(back, { date: '2026-12-27', time: '' }); assert.deepEqual(F.eventTimes(form({ endDate: back.date, endTime: back.time })), v); });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
