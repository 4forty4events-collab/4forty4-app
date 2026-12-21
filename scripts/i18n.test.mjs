// Translations: the three languages carry the same keys and placeholders, every key the
// code asks for exists, and error text reaches the reader in their language.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const out = process.argv[2];
const { STRINGS } = require(path.join(out, 'lib/i18n/strings.js'));
const { appError, errorText } = require(path.join(out, 'lib/i18n/errors.js'));

let passed = 0; let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) passed += 1; else { failed += 1; console.log(`  FAIL ${name}${detail ? `: ${detail}` : ''}`); }
};
const flat = (o, p = '', acc = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') flat(v, `${p}${k}.`, acc); else acc[p + k] = v;
  }
  return acc;
};
const L = { en: flat(STRINGS.en), fr: flat(STRINGS.fr), ar: flat(STRINGS.ar) };
const vars = (s) => [...new Set(String(s).match(/\{\w+\}/g) ?? [])].sort().join();

for (const lang of ['fr', 'ar']) {
  const missing = Object.keys(L.en).filter((k) => !(k in L[lang]));
  const extra = Object.keys(L[lang]).filter((k) => !(k in L.en));
  ok(`${lang} has every English key`, !missing.length, missing.slice(0, 20).join(', '));
  ok(`${lang} has no stray keys`, !extra.length, extra.slice(0, 20).join(', '));
  const bad = Object.keys(L.en).filter((k) => k in L[lang] && vars(L.en[k]) !== vars(L[lang][k]));
  ok(`${lang} uses the same placeholders`, !bad.length, bad.slice(0, 20).join(', '));
}

const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
});
['components', 'screens', 'lib', 'providers'].forEach(walk);
files.push('App.js');
const unknown = [];
for (const f of files) {
  if (f.includes(path.join('i18n', 'strings'))) continue;
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\b(?:t|tr)\(\s*'([a-zA-Z]\w*\.[\w.]+)'/g)) if (!(m[1] in L.en)) unknown.push(`${path.basename(f)} ${m[1]}`);
  for (const m of src.matchAll(/appError\('([\w.]+)'/g)) if (!(m[1] in L.en)) unknown.push(`${path.basename(f)} ${m[1]}`);
}
ok('every key used in code exists', !unknown.length, unknown.slice(0, 30).join(', '));

const { t } = { t: (k) => L.fr[k] ?? k };
ok('app errors translate', errorText(appError('err.placeName', 'x'), t) === L.fr['err.placeName']);
ok('dropped connections translate', errorText(new TypeError('Failed to fetch'), t) === L.fr['err.network']);
ok('invite rule translates', errorText({ message: 'You can only add people who follow you.' }, t) === L.fr['err.followOnly']);
ok('unknown errors keep their wording', errorText(new Error('Odd server message'), t) === 'Odd server message');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
