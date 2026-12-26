// Catalogue audit rules, on invented places.
import assert from 'node:assert/strict';
import { plusCode, codeIn, codeDistance, samePlace, wilayaByTown } from '../tools/discovery/lib/leftovers.mjs';
assert.equal(plusCode(47.365590, 8.524997).full.slice(0, 11), '8FVC9G8F+6X'); assert.equal(plusCode(36.7207435, 3.1840677).short, 'P5CM+7J'); assert.equal(codeIn('P5CM+7J7, Bab Ezzouar'), 'P5CM+7J'); assert.equal(codeIn('24 Av. des Pins'), null);
assert.ok(codeDistance('P5CM+7J7, Bab Ezzouar', 36.7207435, 3.1840677) < 12); assert.ok(codeDistance('P5CM+7J7, Bab Ezzouar', 36.75, 3.05) > 9000); assert.equal(codeDistance('Bab Ezzouar', 36.7, 3.1), null);
const p = (name, kind, phone = null) => ({ name, kind, phone }); const c = (a, b, m) => samePlace(a, b, m).class;
assert.equal(c(p('Café Yasmina Nour', 'food'), p('café yasmina-nour', 'food'), 5), 'same'); assert.equal(c(p('Bastion 99', 'culture'), p('Bastion 99', 'outdoor'), 100), 'same', 'one name in full, two map categories');
assert.equal(c(p('Marché Zitoun', 'shopping'), p('Zitoun Hotel', 'stay'), 30), 'distinct', 'a market is not the hotel that shares its name'); assert.equal(c(p('Hotel Sidi Yahia', 'stay'), p('Pizzeria Sidi Yahia', 'food'), 90), 'distinct', 'a neighbourhood is not a name');
assert.equal(c(p('Palmette', 'food', '1'), p('Grand Hotel Azur', 'stay', '1'), 10), 'distinct', 'a switchboard'); assert.equal(c(p('Azur Pizza', 'food', '1'), p('Pizzeria Azur', 'food', '1'), 400), 'same');
assert.equal(c(p('Pizza Joya', 'food'), p('Pizza Joya', 'food'), 4000), 'distinct', 'a second branch'); assert.equal(c(p('Pizza Joya', 'food', '1'), p('Pizza Joya', 'food', '1'), 600), 'person'); assert.equal(c(p('Kahina Voyages', 'agency'), p('Kahena Voyages', 'agency'), 6), 'person');
assert.equal(wilayaByTown('N69, Douaouda'), 'tipaza'); assert.equal(wilayaByTown('HWC5+GJW, Boufarik'), 'blida'); assert.equal(wilayaByTown('Hydra'), null);
console.log('leftovers: all passed');
