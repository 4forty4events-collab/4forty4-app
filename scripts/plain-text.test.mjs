// Text from web pages shows characters, never codes; and the paid Google import stores no photo.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import assert from 'node:assert';
const { plain, streetAddress, townOf } = createRequire(path.join(process.argv[2], 'x.js'))(path.join(process.argv[2], 'lib/format.js'));
for (const [a, b] of [['Bed &amp;amp; Breakfast', 'Bed & Breakfast'], ['L&#39;Atelier', "L'Atelier"], ['caf&eacute;', 'café'], ['Marks & Co', 'Marks & Co'], ['a&b;c', 'a&b;c'], ['', ''], [null, null], [undefined, undefined], ['&#x1F600;', '😀'], ['x&#0;y', 'x y']]) assert.equal(plain(a), b);
const src = fs.readFileSync('supabase/functions/import-places/index.ts', 'utf8'); assert.ok(!/places\.photos|\/media\?|R2_|\.photos/.test(src)); assert.match(src, /cover_image_url: null/);
for (const [a, b] of [['Q3P5+62J, Rue Didouche, Alger', 'Rue Didouche, Alger'], ['P3FJ+QPG, Kouba, Algeria', 'Kouba, Algeria'], ['P569+779 Placette, Oued Smar', 'Placette, Oued Smar'], ['12 Rue A+B, Alger', '12 Rue A+B, Alger'], ['Q3P5+62J', null], [null, null]]) assert.equal(streetAddress(a), b); // the map's grid code is not an address
for (const [c, a, b] of [['Algiers Metro', 'M493+M4J, Baraki 16000, Algeria', 'Baraki'], ['Algiers Metro', 'Oran, Algeria', 'Oran'], ['Algiers Metro', null, null], ['Hydra', 'Oran, Algeria', 'Hydra']]) assert.equal(townOf(c, a), b);
// What a place page says about its sources.
const { placeSources } = createRequire(path.join(process.argv[2], 'x.js'))(path.join(process.argv[2], 'lib/live/placeSources.js'));
const site = { field: 'hours', source: 'website', source_ref: 'http://www.adios.dz/ (schema.org, read)', retrieved_at: '2026-12-24' };
assert.deepEqual(placeSources([{ field: 'hours', source: 'osm', source_ref: 'node/1' }], true), { hours: { kind: 'osm' }, osm: true });
assert.deepEqual(placeSources([site], true), { hours: { kind: 'site', host: 'adios.dz', at: '2026-12-24' }, osm: false });
assert.deepEqual(placeSources([site, { field: 'position', source: 'osm_nominatim', source_ref: 'node/2' }], false), { hours: null, osm: true });
assert.deepEqual(placeSources([{ field: 'name', source: 'overture', source_ref: 'x' }], true), { hours: null, osm: false }); assert.deepEqual(placeSources(null, true), { hours: null, osm: false });
console.log('plain text: 27 checks passed');
