// A fault report may carry a browser's sentence and places in our code, and nothing a person wrote. Invented people.
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import path from 'node:path';
const { describe, sentence, places, family, isChunkFault } = createRequire(path.join(process.cwd(), 'x.js'))(path.join(process.argv[2], 'lib/faults/describe.js'));
const E = (n, m, s) => Object.assign(new Error(m), { name: n, stack: s ?? '' });
for (const m of ["Cannot read properties of undefined (reading 'title')", "undefined is not an object (evaluating 'item.venue.name')", 't.map is not a function', "Can't find variable: foo", 'Minified React error #310', 'x is not defined']) assert.equal(sentence(E('TypeError', m)), m.match(/^Minified React error #310/) ? 'Minified React error #310' : m);
// what must never leave the phone
for (const m of ['Amina said she is not a function of time', 'Message "see you at 8, Karim" could not be sent', 'https://purday.app/join/abc123', 'amina@example.org is not valid', '+213 550 12 34 56', "Cannot read properties of undefined (reading 'Karim Benali')", 'duplicate key (user_id)=(1f0c…)', 'JSON Parse error: Unexpected token in {"body":"hello"}', 'Rendez-vous à Tipaza'])
  { const s = sentence(E('Error', m)); assert.ok(!/amina|karim|benali|tipaza|hello|213|purday\.app|1f0c/i.test(s), `${m} -> ${s}`); }
assert.equal(sentence(undefined), 'other'); assert.equal(sentence('a string somebody threw'), 'other');
assert.ok(isChunkFault(E('TypeError', 'Failed to fetch dynamically imported module: https://purday.app/_expo/x.js'))); assert.equal(sentence(E('Error', 'Importing a module script failed.')), 'a part of the app did not download');
assert.equal(places('TypeError: x\n at a (https://purday.app/_expo/static/js/web/index-456095b8c3668e7221bf1a7bb398017f.js:12:3456)\n at https://purday.app/_expo/static/js/web/AboutScreen-456095b8c3668e7221bf1a7bb398017f.js?u=amina:1:22'), 'index:12:3456 < AboutScreen:1:22');
assert.equal(places('at https://purday.app/join/secret-token'), '');
assert.equal(family('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'), 'iphone safari 18'); assert.equal(family('Mozilla/5.0 (Linux; Android 14; SM-A155F) Chrome/140.0.0.0 Mobile Safari/537.36'), 'android chrome 140');
const d = describe(E('AminaError', 'x is not defined'), { kind: 'nonsense', screen: 'p/venue/123', release: 'zz', ua: '' }); assert.deepEqual([d.kind, d.name, d.screen, d.release], ['quiet', 'Error', null, null]);
assert.deepEqual(Object.keys(d).sort(), ['browser', 'detail', 'kind', 'name', 'place', 'release', 'screen']);
console.log('faults: all good');
