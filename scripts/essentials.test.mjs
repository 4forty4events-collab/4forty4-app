// node scripts/essentials.test.mjs: map features -> "Around here" rows.
let p = 0, f = 0; const ok = (n, c) => { c ? p++ : (f++, console.log('FAIL', n)); };
const { essentialKind, groupEssentials, essentialsQuery } = await import('../lib/essentialsModel.js');
ok('pharmacy', essentialKind({ amenity: 'pharmacy' }) === 'pharmacy');
ok('cash machine', essentialKind({ amenity: 'atm' }) === 'cash');
ok('private parking is not offered', essentialKind({ amenity: 'parking', access: 'private' }) === null);
ok('metro station is transport', essentialKind({ station: 'subway', railway: 'station' }) === 'transit');
ok('a restaurant is not an essential', essentialKind({ amenity: 'restaurant' }) === null);
const at = { lat: 36.78, lng: 3.06 };
const els = [
  { type: 'node', id: 1, lat: 36.7805, lon: 3.06, tags: { amenity: 'pharmacy', name: 'Pharmacie A' } },
  { type: 'node', id: 2, lat: 36.7820, lon: 3.06, tags: { amenity: 'pharmacy', name: 'Pharmacie B' } },
  { type: 'node', id: 3, lat: 36.7830, lon: 3.06, tags: { amenity: 'pharmacy', name: 'Pharmacie C' } },
  { type: 'node', id: 4, lat: 36.7801, lon: 3.06, tags: { shop: 'convenience' } },
  { type: 'way', id: 5, center: { lat: 36.7802, lon: 3.0602 }, tags: { amenity: 'parking' } },
  { type: 'node', id: 6, lat: 36.80, lon: 3.06, tags: { amenity: 'atm', name: 'Too far' } },
];
els.push({ type: 'node', id: 7, lat: 36.7803, lon: 3.06, tags: { railway: 'station', station: 'subway', name: 'Place des Martyrs' } }, { type: 'node', id: 8, lat: 36.7806, lon: 3.06, tags: { amenity: 'bus_station', name: 'Place des Martyrs' } });
const g = groupEssentials(els, at.lat, at.lng);
ok('the same name twice in one kind is one row, the nearest', g.filter((x) => x.name === 'Place des Martyrs').map((x) => x.id).join() === 'node/7');
ok('two nearest per kind, nearest first', g.filter((x) => x.kind === 'pharmacy').map((x) => x.name).join() === 'Pharmacie A,Pharmacie B');
ok('an unnamed shop is not listed', !g.some((x) => x.kind === 'groceries'));
ok('unnamed parking is listed (way centre used)', g.some((x) => x.kind === 'parking' && x.id === 'way/5'));
ok('nothing beyond the walk radius', !g.some((x) => x.name === 'Too far'));
ok('distances are real metres', g.find((x) => x.name === 'Pharmacie A').m === 56);
ok('box is around the place, ~700 m', /36\.77\d+,3\.05\d+,36\.78\d+,3\.06\d+/.test(essentialsQuery(at.lat, at.lng)));
console.log(`essentials: ${p} passed, ${f} failed`); process.exit(f ? 1 : 0);
