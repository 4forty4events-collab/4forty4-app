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
t('sold out from the source shows until the event ends', () => { assert.equal(id(ev(5, 9, { status: 'sold_out' })), 'soldOut'); assert.equal(id(ev(-5, -1, { status: 'sold_out' })), 'ended'); });
t('jsonld: a page whose text contradicts its start time is flagged', () => { const J = require(path.join(process.argv[2], 'lib/events/jsonld.js')); assert.deepEqual(J.statedStartTimes("Jour 1 : Départ d'Alger à 23h, accueil"), ['23:00']); assert.deepEqual(J.statedStartTimes("départ vers l'aéroport - Jour 08 : Arrivée"), []); assert.deepEqual(J.startConflict({ startTime: '2026-12-31T21:00:00Z', description: "Départ d'Alger à 23h" }), { stated: ['23:00'], structured: '22:00' }); assert.equal(J.startConflict({ startTime: '2026-12-31T22:00:00Z', description: "Départ à 23h00" }), null); assert.equal(J.startConflict({ startTime: '2026-12-31T22:00:00Z', description: 'Concert de chaâbi' }), null); });
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
