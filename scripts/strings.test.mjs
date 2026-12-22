// node scripts/strings.test.mjs: the catalogue parses, and every English key exists in
// French and Arabic (a missing one would silently show English to those readers).
const { STRINGS } = await import(new URL('../lib/i18n/strings.js', import.meta.url));
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
const en = flat(STRINGS.en); let missing = 0;
for (const lang of ['fr', 'ar']) {
  const have = new Set(flat(STRINGS[lang]));
  const gone = en.filter((k) => !have.has(k));
  if (gone.length) { missing += gone.length; console.log(`${lang}: ${gone.length} missing, e.g. ${gone.slice(0, 8).join(', ')}`); }
}
console.log(`strings: ${en.length} English keys; ${missing ? `${missing} missing translations` : 'French and Arabic complete'}`);
process.exit(missing ? 1 : 0);
