import assert from 'node:assert/strict';
import { classify, duplicates } from '../tools/discovery/lib/inclusion.mjs';
const d = (name, category, g, review_count = 0, x = {}) => { const r = classify({ name, category, ...x }, g ? { category: g, review_count } : null); return r.to ? `${r.decision}:${r.to}` : r.decision; };
// what people go out for stays, however small the paperwork
for (const [n, c, g, r] of [['Martyrs\' Square', 'tourism', 'Attraction touristique', 6711], ['Placette bouneta', 'tourism', 'Attraction touristique', 20], ['Jardin Olof Palme', 'outdoor', 'Jardin', 108], ['Square Port Saïd', 'outdoor', 'Jardin', 3], ['Forêt de Zéralda', 'outdoor', 'Bois', 0], ['Musée du Bardo', 'culture', 'Musée', 12], ['5 July 1962 Stadium', 'sports', 'Stade', 3328], ['Piscine olympique', 'sports', 'Piscine', 21], ['AKHY PADEL Dz', 'sports', 'Club de padel', 5], ['Hall omnisports', 'sports', 'Complexe sportif', 4], ['Hôtel Faiz', 'hotel', null, 0], ['Plage La Sirène', 'outdoor', 'Plage', 72]]) assert.equal(d(n, c, g, r), 'keep', n);
assert.equal(d('Stade', 'sports', 'Stade', 3), 'hide'); assert.equal(d('Two Pitches', 'sports', 'Stade', 1), 'hide');
assert.equal(d('Stade du quartier', 'sports', 'Stade', 3, { website: 'https://x.dz' }), 'keep'); // can be followed or booked
assert.equal(d('Judo Club Souidania', 'sports', 'Club de sport', 1), 'verify'); assert.equal(d('حديقة', 'outdoor', 'حديقة', 1), 'hide');
assert.equal(d('Sunny apartment near the beach', 'outdoor', null), 'hide'); assert.equal(d('Seguia Appart-Hôtel', 'hotel', 'Résidence', 20), 'keep');
assert.equal(d('Garmin Algerie', 'hotel', 'Fournisseur de GPS', 81), 'hide'); assert.equal(d('Hammam saad', 'wellness', 'Siège social', 2), 'verify'); // name disagrees: a person decides
assert.equal(d('Take off travel', 'tourism', 'Voyagiste', 2), 'recategorise:travel'); assert.equal(d('Infinity gym', 'sports', 'Salle de gym', 58), 'recategorise:wellness'); assert.equal(d('Rmila Beach', 'tourism', 'Attraction touristique', 25), 'recategorise:outdoor');
assert.equal(d('Stade', 'sports', 'Stade', 3, { organizer_id: 'x' }), 'keep'); assert.equal(d('Stade', 'sports', 'Stade', 3, { last_curated_at: '2026-01-01' }), 'keep');
// members of the armed forces only: out. The army in a museum's or a restaurant's name: in.
for (const [n, c, g] of [['National Army Club', 'hotel', 'رابطة القوات المسلحة'], ['Cercle de garnison', 'restaurant', null], ['Mess des officiers', 'restaurant', 'Restaurant'], ['نادي الضباط', 'culture', null]]) assert.equal(d(n, c, g, 700), 'hide', n);
for (const [n, c, g] of [["Musée central de l'Armée", 'culture', 'Musée'], ['متحف الجيش', 'culture', 'رابطة القوات المسلحة'], ['Army Burger', 'restaurant', 'Restaurant'], ["Place de l'Armée", 'tourism', 'Attraction touristique'], ['Club des Pins', 'outdoor', 'Plage']]) assert.equal(d(n, c, g, 700), 'keep', n);
const p = (id, name, latitude, s = 0) => ({ id, name, category: 'cafe', latitude, longitude: 3, s });
assert.deepEqual(duplicates([p('a', 'Café Tonton', 36.7, 1), p('b', 'Tonton', 36.7005, 5), p('c', 'Tonton', 36.8)], (x) => x.s).map((x) => [x.row.id, x.keep.id]), [['a', 'b']]);
console.log('inclusion: all passed');
