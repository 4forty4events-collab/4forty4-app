// One small page per root cause of the corrections made by hand in Discover RC2. Invented pages.
import assert from 'node:assert/strict';
import { settle, townFrom, departuresOf, returnsOf, linesOf } from '../lib/events/facts.js';
import { describe, unsupported } from '../lib/events/describe.js';
import { findDates } from '../lib/events/listing.js';
import { scanOrganiser, verdictFor, fingerprint } from '../lib/events/harvest.js';
import { canPublishAlone } from '../lib/events/quality.js';
const now = Date.parse('2026-12-26T10:00:00Z'); const p = (...l) => l.map((x) => `<p>${x}</p>`).join('');
const check = (item, ...lines) => settle({ time: null, endDate: null, price: null, notes: [], ...item }, p(item.title, ...lines), { now });
const has = (r, c) => assert.ok(r.problems.includes(c), `${c} expected, got ${r.problems}`); const clean = (r) => assert.deepEqual(r.problems, []);

// dates
assert.deepEqual(findDates('21 Jan → 28 Jan 2027').map((d) => [d.start, d.end]), [['2027-01-21', '2027-01-28']], 'an arrow is a range');
assert.deepEqual(findDates('Dec 28, 2026 - Jan 1, 2027').map((d) => [d.start, d.end]), [['2026-12-28', '2027-01-01']]);
assert.deepEqual(findDates('dimanche 27 et lundi 28 décembre 2026').map((d) => [d.start, d.end]), [['2026-12-27', '2026-12-28']]);
const TRIP = ['Agence Sable Travel', '5 jours / 4 nuits', 'par personne', 'Hébergement en demi-pension', 'Départ de', 'Alger', 'Transport', 'Bus'];
let r = check({ title: 'Circuit Ihrir', startDate: '2027-01-28', trip: true }, ...TRIP, 'Upcoming departures', '21 Jan → 28 Jan 2027', '30 Jan → 6 Feb 2027');
assert.deepEqual([r.item.startDate, r.item.endDate, r.item.other_dates], ['2027-01-21', '2027-01-28', ['2027-01-30']], 'the return date is not the start'); assert.match(r.corrections[0].why, /return date/); clean(r);
r = check({ title: 'Ghardaïa en bus (17 et 30 décembre)', startDate: '2026-12-30', endDate: '2027-01-01', price: 16500, currency: 'DZD', trip: true }, ...TRIP, 'À partir de', '16 500 DA', 'Dates de départ', '30 décembre 2026', 'retour le 2 janvier 2027', '20 000', 'DA');
assert.deepEqual([r.item.endDate, r.item.price, r.item.title], ['2027-01-02', 20000, 'Ghardaïa en bus'], 'this departure’s return and price, not the headline’s'); clean(r);
r = check({ title: 'Taghit, camping et soirée', startDate: '2026-12-28', endDate: '2026-12-31', trip: true }, ...TRIP, 'Dates de départ', '28 décembre 2026', '15 900', 'DA');
assert.equal(r.item.endDate, null, 'a return date is never counted from "5 jours"'); has(r, 'return_unstated');
r = check({ title: 'Taghit et Béchar', startDate: '2026-12-28', price: 25500, currency: 'DZD', trip: true }, ...TRIP, 'Dates de départ', '28 décembre 2026', 'retour le 2 janvier 2027', '25 500 DA', 'À propos', 'Départ du 28 : +3 500 DA'); has(r, 'price_supplement');
r = check({ title: 'Réveillon à Biskra', startDate: '2026-12-30', price: 15900, currency: 'DZD', trip: true }, ...TRIP, 'du 30 décembre 2026 au 01 janvier 2027', 'TARIFS AGENCES', 'Chambre double : 15 900 DA'); has(r, 'trade_rate');
r = check({ title: 'Ghardaïa, 4 jours', startDate: '2026-12-26', trip: true }, ...TRIP, 'Dates de départ', '26 décembre 2026', 'retour le 29 décembre 2026'); has(r, 'departed');
assert.deepEqual(returnsOf('09 Janvier, par avion retour 15/01', '2027-01-09'), ['2027-01-15']); assert.deepEqual(returnsOf('3 jours en bus (29 décembre – 1er janvier)', '2026-12-29'), ['2027-01-01']);
assert.deepEqual(departuresOf(['x', 'Dates de départ', '1 mars 2027', 'retour le 4 mars 2027', '9 900 DA'], { now }), [{ start: '2027-03-01', end: '2027-03-04', price: 9900 }]);
// wrong year, wrong weekday, two dates, over
has(check({ title: 'Concert X', startDate: '2027-01-02', venue: 'Salle A' }, 'vendredi 2 janvier 2027', 'Lieu : Salle A, Oran'), 'weekday_mismatch');
has(check({ title: 'Festival du conte 2025', startDate: '2027-01-02', venue: 'Salle A' }, '2 janvier 2027', 'Lieu : Salle A, Oran'), 'year_conflict');
has(check({ title: 'Soirée andalouse', startDate: '2026-12-29', venue: 'Dar A' }, 'Date : 29 décembre 2026 selon la fiche (samedi 19 décembre 2026)', 'Lieu : Dar A, Alger'), 'two_dates');
has(check({ title: 'Semaine culturelle', startDate: '2026-12-28', endDate: '2026-12-31', venue: 'Maison de la culture' }, 'du 28 au 30 décembre 2026', 'Lieu : Maison de la culture, Oran'), 'end_conflict');
has(check({ title: 'Foire', startDate: '2026-12-20', endDate: '2026-12-26', venue: 'Palais B' }, 'du 20 au 26 décembre 2026', 'Lieu : Palais B, Oran'), 'last_day');
has(check({ title: 'Concert Y', startDate: '2027-01-05', venue: 'Salle A' }, 'Bientôt', 'Lieu : Salle A, Oran'), 'date_not_visible');
// place
r = check({ title: 'Programme d’hiver', startDate: '2026-12-22', endDate: '2026-12-30', venue: 'Théâtre Régional de Sidi Bel Abbès', address: '2 rue X, Hussein Dey 16040' }, 'Dates : du 22 au 30 décembre 2026', 'Lieu : Salle de cinéma El Assala, Sidi Bel Abbès', 'Tarif : 150 DZD');
assert.deepEqual([r.item.venue, r.item.town, r.item.price, r.item.address], ['Salle de cinéma El Assala', 'Sidi Bel Abbès', 150, null]); clean(r);
assert.equal(townFrom('Bibliothèque Demouche Mohamed, Frenda, Tiaret'), 'Frenda'); assert.equal(townFrom('Galerie G, Hydra, Alger'), 'Algiers'); assert.equal(townFrom('Palais Imama, Mansourah, Tlemcen'), 'Tlemcen');
has(check({ title: 'Festival du chant', startDate: '2026-12-28', venue: 'Touggourt', place: 'Touggourt' }, '28 décembre 2026', 'Lieu : Touggourt'), 'venue_unstated');
clean(check({ title: 'Trail des crêtes', startDate: '2027-03-20', place: 'Boumerdès' }, 'samedi 20 mars 2027'));
has(check({ title: 'Marathon du désert', startDate: '2027-03-16', place: 'Tindouf' }, 'mardi 16 mars 2027', 'dans les camps, près de la ville algérienne de Tindouf'), 'town_approximate');
// price, audience, title
assert.equal(check({ title: 'Expo', startDate: '2027-01-05', venue: 'Galerie A' }, '5 janvier 2027', 'Lieu : Galerie A, Oran', 'Tarif : Accès libre').item.price, 0);
assert.equal(check({ title: 'Expo', startDate: '2027-01-05', venue: 'Galerie A', price: 900, currency: 'DZD', evidence: 'page' }, '5 janvier 2027', 'Lieu : Galerie A, Oran', 'Billets : 500 DA').item.price, null, 'a price the page doesn’t show is dropped');
assert.equal(check({ title: 'Rencontre sur le cinéma', startDate: '2027-01-05', venue: 'Maison A' }, '5 janvier 2027', 'chercheurs, universitaires', 'communications scientifiques').item.specialist, true);
assert.equal(check({ title: 'DJANET - TADRART ROUGE', startDate: '2027-01-05', trip: true }, ...TRIP).item.title, 'Djanet - Tadrart Rouge');
r = check({ title: 'Festival', startDate: '2027-01-05', venue: 'Salle A' }, '5 janvier 2027', 'Lieu : Salle A, Oran', 'Autres événements', 'Tarif : 900 DA', '9 janvier 2027'); assert.equal(r.item.price, null, 'what follows "other events" belongs to them');
// descriptions
r = check({ title: 'Journées', startDate: '2026-12-27', endDate: '2026-12-30', venue: 'Théâtre A' }, 'Dates : du 27 au 30 décembre 2026', 'Genre : Théâtre jeune public, conte', 'Horaire : 14:00', 'Lieu : Théâtre A, Oran', 'Tarif : Gratuit', '34e édition');
assert.equal(describe(r.item, r.facts), 'Théâtre jeune public, conte. 34e édition. Horaires : 14:00. Entrée gratuite.'); assert.deepEqual(unsupported(describe(r.item, r.facts), r.text), []);
assert.deepEqual(unsupported('Concert de Khaled le 28 décembre à 20h00, 1 500 DA, « La Nuit »', r.text), ['1 500 da', '20h00', '28 decembre', 'La Nuit', 'Khaled']);
assert.equal(describe({ title: 'X', startDate: '2027-01-05' }, {}), null, 'nothing stated, nothing written');

// between items
const base = { evidence: 'page', notes: [], problems: [], event_status: 'scheduled', category: 'culture', city: 'Oran', place: 'Salle Es-Saâda', price: null };
const prog = { ...base, source_url: 'a', title: 'Programme d’hiver', start_date: '2026-12-20', end_date: '2026-12-31', parts: [{ date: '2026-12-27', text: 'Cirque Amine, acrobaties' }] };
const V = (x, o) => verdictFor(x, { events: [], items: [], now, ...o });
assert.equal(V({ ...base, source_url: 'b', title: 'Spectacle « Cirque Amine 2 » - Salle Es-Saâda', start_date: '2026-12-27' }, { items: [prog] }).note, 'part_of_programme');
assert.equal(V({ ...base, source_url: 'b', title: 'Spectacle « Cirque Amine 2 »', start_date: '2026-12-28' }, { items: [prog] }).verdict, 'new', 'another day is another show');
const coach = { ...base, category: 'tourism', city: null, place: null, destination: 'Taghit', host_name: 'Vara', price: 29000, start_date: '2026-12-28', source_url: 'c', title: 'Taghit et Béni Abbès, tout compris' };
assert.equal(V({ ...coach, source_url: 'd', title: 'Programme fin d’année à Taghit' }, { items: [coach] }).note, 'same_offer');
const past = { id: 'E', source_url: 'u', title: 'Rando', start_time: '2026-12-10T07:00:00Z', end_time: null, status: 'scheduled' };
assert.equal(V({ ...base, source_url: 'u', title: 'Rando', start_date: '2027-01-10' }, { events: [past] }).verdict, 'new', 'the next date of something finished is not a move');
assert.equal(V({ ...base, source_url: 'x', title: 'Y', start_date: '2027-01-10', problems: ['two_dates'] }).verdict, 'conflict');

// a whole visit
const page = (t, d, extra = '') => p(t, `Dates : ${d}`, 'Lieu : Salle A, Oran', 'Organisateur : Association Nour', extra);
const site = { 'https://list.dz/': `<a href="/events/un-concert">Concert Un</a> 8 janvier 2027 <a href="/events/rap-du-15">Soirée rap</a> 15 janvier 2027 <a href="/events/rap-du-22">Soirée rap</a> 22 janvier 2027`, 'https://list.dz/events/un-concert': page('Concert Un', '8 janvier 2027'), 'https://list.dz/events/rap-du-15': page('Soirée rap', '15 janvier 2027'), 'https://list.dz/events/rap-du-22': page('Soirée rap', '22 janvier 2027') };
let calls = 0; const getPage = async (u) => { calls += 1; if (!(u in site)) throw Object.assign(new Error(u), { reason: 'http_404' }); return { html: site[u], url: u }; };
const org = { name: 'List DZ', kind: 'listing', website: 'https://list.dz/', scanUrls: ['https://list.dz/'] }; const v = await scanOrganiser(org, { getPage, now });
assert.deepEqual(v.items.map((x) => [x.title, x.start_date, x.host_name, x.other_dates.length, !!x.repeat_of, x.problems.length]), [['Concert Un', '2027-01-08', 'Association Nour', 0, false, 0], ['Soirée rap', '2027-01-15', 'Association Nour', 1, false, 0], ['Soirée rap', '2027-01-22', 'Association Nour', 0, true, 0]], 'a repeat is a second date, and the listing site is not the organiser');
assert.ok(v.items[0].read_at && v.items[0].quotes.date && v.items[0].extracted.start, 'evidence is kept'); assert.equal(calls, 4, 'each page is fetched once');
assert.ok(canPublishAlone({ ...v.items[0], verdict: 'new' })); assert.ok(!canPublishAlone({ ...v.items[0], verdict: 'new', read_at: null })); assert.ok(!canPublishAlone({ ...v.items[0], verdict: 'new', problems: ['two_dates'] }));
calls = 0; const again = await scanOrganiser({ ...org, pageHash: v.pageHash }, { getPage, now }); assert.ok(again.same && calls === 1, 'an unchanged list costs one request');
assert.equal(fingerprint('<p>J-12</p><p>A</p>'), fingerprint('<p>J-11</p><script>1</script><p>A</p>')); assert.notEqual(fingerprint('<p>A</p>'), fingerprint('<p>B</p>'));
assert.ok(linesOf('<nav>Menu</nav><p>x</p>').join() === 'x');
console.log('facts: all passed');
