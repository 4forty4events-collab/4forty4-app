import assert from 'node:assert/strict';
import { findDates, extractListing, priceIn, statusIn, sameTitle, kindOf, tradeOnly } from '../lib/events/listing.js';
const d = (t) => { const x = findDates(t)[0]; return x ? [x.start, x.end, x.time].filter(Boolean).join(' ') : null; };
assert.equal(d('13–16 January 2027'), '2027-01-13 2027-01-16'); assert.equal(d('du 29 décembre 2026 au 2 janvier 2027'), '2026-12-29 2027-01-02'); assert.equal(d('29 décembre – 2 janvier 2027'), '2026-12-29 2027-01-02');
assert.equal(d('mer, 2026/12/30 | , 15:00'), '2026-12-30 15:00'); assert.equal(d('2027-01-22T17:30'), '2027-01-22 17:30'); assert.equal(d('Départ le 02/01/2027'), '2027-01-02'); assert.equal(d('28 Déc 2026 à 20h30'), '2026-12-28 20:30');
assert.equal(d('يوم 8 جانفي 2027'), '2027-01-08'); assert.equal(d('الجمعة 22 أفريل 2027'), '2027-04-22');
assert.equal(d('28 décembre'), null, 'no year, no date'); assert.equal(d('31/02/2027'), null); assert.equal(d('Tél 0550 12 34 56'), null); assert.equal(d('January 15, 2027'), '2027-01-15');
assert.deepEqual(priceIn('à partir de | 15 900 | DA'), { price: 15900, currency: 'DZD' }); assert.deepEqual(priceIn('€999.99'), { price: null, currency: null });
assert.equal(statusIn('Concert ANNULÉ'), 'cancelled'); assert.equal(statusIn('Séance complète'), 'scheduled'); assert.equal(statusIn('COMPLET'), 'sold_out');
assert.ok(sameTitle('Réveillon 2027 à Taghit – camping', 'Reveillon Taghit camping 4x4')); assert.ok(!sameTitle('Concert Legends', 'Concert Freeklane'));
assert.equal(kindOf({ title: 'Semi-marathon de Taghit' }), 'sports'); assert.equal(kindOf({ title: 'Séjour Djanet', organiserKind: 'agency' }), 'tourism'); assert.ok(tradeOnly('Metal Steel & Mining Exhibition')); assert.ok(!tradeOnly('Ramadan au Palais'));
const html = `<a href="/e/a">img</a><a href="/cat/x">Concerts</a><a href="/e/a">Soirée andalouse</a><p>12 février 2027, 19h00</p><p>1 500 DA</p>
<a href="/e/b">Protégé : essai</a> 13 février 2027 <a href="/e/c">Trip to Djanet</a> 3 jours / 2 nuits <b>14 Fév 2027</b> <a href="/e/d">Old night</a> 1 février 2020 <a href="https://other.dz/z">Ad</a> 15 février 2027`;
const r = extractListing(html, { pageUrl: 'https://x.dz/agenda', now: Date.parse('2027-01-01') });
assert.deepEqual(r.map((x) => [x.title, x.startDate, x.endDate, x.time, x.price]), [['Soirée andalouse', '2027-02-12', null, '19:00', 1500], ['Trip to Djanet', '2027-02-14', '2027-02-16', null, null]]);
console.log('listing: all passed');
