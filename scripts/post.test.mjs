// An organiser's own post into a structured outing. Captions here are written for the test, in the
// shapes organisers really use, except the first: the owner's worked example.
import assert from 'node:assert/strict';
import { comparePost, postDates, readPost, timeIn } from '../lib/events/post.js';
const now = Date.parse('2026-12-20T10:00:00Z'); const read = (caption, x = {}) => readPost({ caption, url: 'https://www.instagram.com/p/A/', postedAt: '2026-12-18T09:00:00Z', ...x }, { now });

const SNOW = `❄️ SNOW HIKE – TALA GUILEF | DJURDJURA ❄️

Vivez une randonnée hivernale au cœur des forêts enneigées de Tala Guilef.

📅 Dimanche 27 décembre 2026
🥾 Distance : 8 km aller-retour
🟢 Difficulté : Facile
🌲 Circuit : Sentier forestier de montagne
🚌 Départ : 07:00 – Alger Centre (1er Mai)
🔙 Retour : 20:00 sur Alger
💰 Tarif : 2 500 DA par personne
📩 Réservation : message privé`;
let x = read(SNOW); assert.equal(x.kind, 'excursion'); let i = x.item;
assert.deepEqual([i.title, i.start_date, i.end_date, i.start_time, i.end_time, i.price, i.currency, i.destination, i.problems, i.event_status], ['Snow Hike – Tala Guilef | Djurdjura', '2026-12-27', null, '07:00', '20:00', 2500, 'DZD', 'Tala Guilef', [], 'scheduled']);
assert.deepEqual([i.trip.distance_km, i.trip.distance_both_ways, i.trip.difficulty, i.trip.circuit, i.trip.departure_place, i.trip.departure_time, i.trip.return_time, i.trip.return_place, i.trip.price_basis, i.trip.booking, i.trip.area], [8, true, 'easy', 'Sentier forestier de montagne', 'Alger Centre (1er Mai)', '07:00', '20:00', 'Alger', 'person', ['message'], 'Djurdjura']);
assert.ok(i.trip.activities.includes('hike') && i.trip.activities.includes('snow')); assert.ok(!('capacity' in i.trip) && !('phones' in i.trip), 'what the post does not say is absent'); assert.ok(i.words.includes('Vivez une randonnée'), 'the original text is kept'); assert.equal(i.host_name, null);

// the year comes from when it was posted, and only the weekday makes that certain
i = read('Randonnée à Chréa\nVendredi 1 janvier, départ 7h00 du 1er Mai\nPrix : 1800 DA').item; assert.deepEqual([i.start_date, i.start_time, i.problems, i.notes], ['2027-01-01', '07:00', [], ['year_from_post']]);
assert.ok(read('Randonnée à Chréa\nSamedi 1 janvier, départ 7h00\nPrix : 1800 DA').item.problems.includes('weekday_mismatch')); assert.ok(read('Randonnée à Chréa\n3 janvier, départ 7h00\nPrix : 1800 DA').item.problems.includes('year_unstated'));
// ranges, in three languages
i = read('BIVOUAC TAGHIT\nDu Mercredi 30 décembre au Samedi 2 janvier\nTarif : 24 000 DA\nRéservation en DM').item; assert.deepEqual([i.start_date, i.end_date, i.price, i.destination, i.problems], ['2026-12-30', '2027-01-02', 24000, 'Taghit', []]);
i = read('رحلة منظمة الى تيميمون\nالانطلاق يوم الخميس 7 جانفي 2027 على الساعة 21:30\nالعودة يوم الاحد 10 جانفي 2027\nالسعر 19000 دج للشخص\nالسعر يشمل:\nالنقل في حافلة مريحة\nمرشد سياحي\n\nلحجز اماكنكم ارسلوا رسالة').item;
assert.deepEqual([i.start_date, i.end_date, i.start_time, i.price, i.destination, i.trip.included, i.trip.booking, i.problems], ['2027-01-07', '2027-01-10', '21:30', 19000, 'Timimoun', ['النقل في حافلة مريحة', 'مرشد سياحي'], ['message'], []]);
i = read('CAMPING TIKJDA\nDeparture:\nThursday, January 7 at ten pm\nBack:\nSunday January 10 at 9pm\nPrice: 7000 DZ\nPrice includes:\nBus\nGuide').item; assert.deepEqual([i.start_date, i.end_date, i.start_time, i.trip.return_time, i.price], ['2027-01-07', '2027-01-10', '22:00', '21:00', 7000]);
// two languages of one post that contradict each other
assert.ok(read('BIVOUAC TIZEGHBANE\nDu Jeudi 7 au Dimanche 10 janvier\nالانطلاق: الخميس 8 جانفي\nالسعر 7000 دج').item.problems.some((p) => /date_conflict|weekday_mismatch/.test(p)));
// a child's price or a hired boat is not the price
i = read('Sortie kayak à Chenoua\nVendredi 8 janvier 2027 départ 8h00\nTarif : 1300 DA par personne\nEnfants : 800 DA\nLocation de kayak + 1200 DA').item; assert.deepEqual([i.price, i.trip.child_price, i.destination, i.trip.area, i.problems], [1300, 800, 'Chenoua', 'Tipaza', []]);
// missing facts are asked about, never filled in
i = read('Grande sortie surprise !\nVendredi 8 janvier 2027\nRéservez vos places').item; assert.deepEqual(i.problems.sort(), ['destination_unclear', 'price_unstated']); assert.equal(i.price, null);
assert.ok(read('Séjour à Djanet 5 jours\nDépart le mardi 5 janvier 2027\nPrix : 60 000 DA').item.problems.includes('return_unstated')); assert.equal(read('Voyage à Istanbul\nDépart le mardi 5 janvier 2027\nPrix : 160 000 DA').item.audience, 'abroad');
i = read('COMPLET ! Randonnée à Tikjda\nVendredi 8 janvier 2027\nTarif : 2000 DA').item; assert.equal(i.event_status, 'sold_out'); assert.equal(read('Sortie du vendredi 8 janvier 2027 à Tikjda ANNULÉE à cause de la météo').item.event_status, 'cancelled');
assert.ok(read('Randonnée à Tikjda\nVendredi 4 décembre 2026 départ 7h\nTarif : 2000 DA').item.notes.includes('over'));
// what is not a trip
for (const [t, kind] of [['Merci à tous pour cette belle randonnée ! Bravo aux participants 👏', 'general'], ['🎁 Concours : gagnez une sortie gratuite, vendredi 8 janvier 2027, prix 2000 DA', 'general'], ['Pour toute demande d’information ou de réservation : merci de nous contacter par message privé', 'general'], ['Summer ☀️⛱️', 'irrelevant'], ['#reels #trending #instagram', 'irrelevant'], ['La patience est une vertu que la montagne enseigne', 'irrelevant'], ['Nos départs :\nTikjda vendredi 8 janvier 1500 DA\nChréa samedi 9 janvier 1800 DA\nChenoua vendredi 15 janvier 1300 DA', 'several']]) assert.equal(read(t).kind, kind, t);

// the same trip again
const base = { ...read(SNOW).item, state: 'published', event_id: 'E1' }; const again = (c, u = 'https://www.instagram.com/p/B/') => comparePost(readPost({ caption: c, url: u, postedAt: '2026-12-19T09:00:00Z' }, { now }).item, [base]);
assert.deepEqual([again(SNOW).verdict, again(SNOW).note], ['duplicate', 'posted_again']); let v = again(SNOW.replace('2 500', '2 200')); assert.deepEqual([v.verdict, v.event_id, v.note], ['updated', 'E1', 'changed:price']);
v = again('SNOW HIKE – TALA GUILEF\nDimanche 27 décembre 2026\nComplet ! Réservations closes'); assert.deepEqual([v.verdict, v.note], ['updated', 'changed:event_status']);
assert.equal(readPost({ caption: `Sortie reportée, nouvelle date\n${SNOW}`, postedAt: '2026-12-19' }, { now }).item.event_status, 'scheduled');
v = again(`Sortie reportée, nouvelle date\n${SNOW.replace('Dimanche 27 décembre 2026', 'Vendredi 1 janvier 2027')}`); assert.deepEqual([v.verdict, v.note], ['updated', 'moved_from:2026-12-27']);
v = again(SNOW.replace('Dimanche 27 décembre 2026', 'Vendredi 8 janvier 2027')); assert.equal(v.verdict, 'new', 'the next departure is another outing'); assert.equal(comparePost(read(SNOW.replace('TALA GUILEF | DJURDJURA', 'CHRÉA').replace('Tala Guilef', 'Chréa')).item, [base]).verdict, 'new', 'another place the same day');
assert.equal(timeIn('6h30'), '06:30'); assert.equal(timeIn('à 22h'), '22:00'); assert.equal(timeIn('8 km'), null); assert.equal(postDates('Place du 1er Mai', { postedAt: '2026-12-18' }).length, 0);
console.log('post: all passed');
