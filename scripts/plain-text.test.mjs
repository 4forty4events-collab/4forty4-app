// Text from web pages shows characters, never codes; and the paid Google import stores no photo.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import assert from 'node:assert';
const { plain } = createRequire(path.join(process.argv[2], 'x.js'))(path.join(process.argv[2], 'lib/format.js'));
for (const [a, b] of [['Bed &amp;amp; Breakfast', 'Bed & Breakfast'], ['L&#39;Atelier', "L'Atelier"], ['caf&eacute;', 'café'], ['Marks & Co', 'Marks & Co'], ['a&b;c', 'a&b;c'], ['', ''], [null, null], [undefined, undefined], ['&#x1F600;', '😀'], ['x&#0;y', 'x y']]) assert.equal(plain(a), b);
const src = fs.readFileSync('supabase/functions/import-places/index.ts', 'utf8'); assert.ok(!/places\.photos|\/media\?|R2_|\.photos/.test(src)); assert.match(src, /cover_image_url: null/);
console.log('plain text: 12 checks passed');
