// A made-up catalogue for browser tests: invented names, no production rows.
import { psql } from './lib.mjs';
const NAMES = { cafe: ['Café', 'Salon de thé'], restaurant: ['Restaurant', 'Table'], tourism: ['Musée'], outdoor: ['Jardin', 'Belvédère'], education: ['Atelier'], culture: ['Galerie', 'Théâtre'], sports: ['Terrain'], shopping: ['Concept store'], wellness: ['Hammam'], travel: ['Agence de voyages'], entertainment: ['Bowling'] };
const WORDS = ['Zitoun', 'Yasmine', 'Mergoum', 'Tadla', 'Sirocco', 'Azur', 'Tafoukt', 'Ghezal']; const TOWNS = [['Algiers', 36.76, 3.05], ['Taghit', 30.91, -2.03], ['Oran', 35.7, -0.64], ['Tipaza', 36.59, 2.45]];
export function seedCatalogue() {
  const rows = []; let i = 0;
  for (const [cat, kinds] of Object.entries(NAMES)) for (const w of WORDS) { const [town, lat, lng] = TOWNS[i % 3 === 0 ? i % 4 : 0]; const k = kinds[i % kinds.length]; i += 1; rows.push(`('Essai ${k} ${w}', 'DZ', '${cat}', '${town}', ${lat + ((i * 7) % 40) / 1000}, ${lng + ((i * 13) % 40) / 1000}, 'Lieu inventé pour les tests.', 'Rue ${w}, ${town}', false, 'manual')`); }
  for (let n = 0; n < 12; n += 1) rows.push(`('Essai Terrain de Taghit ${n + 1}', 'DZ', 'sports', 'Taghit', ${30.91 + n / 1000}, -2.03, null, null, ${n >= 2}, 'manual')`); // ten of them hidden, as the catalogue rule does
  psql(`delete from events where title like 'Essai %'; delete from events where venue_id in (select id from venues where name like 'Essai %'); delete from venues where name like 'Essai %'; insert into venues (name, market, category, city, latitude, longitude, description, address, is_stub, source) values ${rows.join(',')}`);
  return rows.length;
}
