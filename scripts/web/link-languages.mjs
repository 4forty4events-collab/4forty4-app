// Tells index.html which files hold the French and Arabic words, so a reader of either starts downloading them
// with the app instead of after it. The names carry a hash, so they are only known once the build is done.
// Usage: node scripts/web/link-languages.mjs [distDir=dist]
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist'), rel = '/_expo/static/js/web/', dir = path.join(dist, rel), page = path.join(dist, 'index.html');
const files = {};
for (const f of fs.readdirSync(dir).filter((n) => /^strings-[0-9a-f]+\.js$/.test(n))) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (/[\u0600-\u06FF]{3}|\\u06[0-9a-f]{2}\\u06/i.test(s)) files.ar = rel + f; else files.fr = rel + f;
}
const html = fs.readFileSync(page, 'utf8'), mark = /\/\*languages\*\/\{[^}]*\}/;
if (!files.fr || !files.ar || !mark.test(html)) { console.error('link-languages: could not tell the language files', files); process.exit(1); }
fs.writeFileSync(page, html.replace(mark, `/*languages*/${JSON.stringify(files)}`));
console.log('link-languages: French and Arabic start with the app');
