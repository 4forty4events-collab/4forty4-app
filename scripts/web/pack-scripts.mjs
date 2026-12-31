// The last step before a deploy: compresses the big scripts as far as Brotli goes. Cloudflare compresses in passing, quickly
// and badly (the main script: 615 KB, against 483 KB here). It passes a file already compressed straight on to browsers that
// ask for Brotli and unpacks it for anyone else (checked on a preview, 31 Dec 2026).
//   - One rule per exact file, never a folder: a missing file is answered with the app's page, which must not be labelled
//     as compressed.
//   - After the secret scan, which cannot read compressed files. `npm run scan:web` does both, in that order.
// Usage: node scripts/web/pack-scripts.mjs [distDir=dist]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = path.resolve(process.argv[2] ?? 'dist'), rel = '/_expo/static/js/web/', dir = path.join(dist, rel), rules = path.join(dist, '_headers');
const MARK = '# Packed by scripts/web/pack-scripts.mjs';
const MOST = 60; // Pages reads at most 100 rules
let head = fs.readFileSync(rules, 'utf8');
if (head.includes(MARK)) { console.error('pack-scripts: this build is already packed'); process.exit(1); }
const { BROTLI_PARAM_QUALITY: Q, BROTLI_PARAM_SIZE_HINT: S } = zlib.constants;
const big = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => ({ f, size: fs.statSync(path.join(dir, f)).size }))
  .filter((x) => x.size > 10240).sort((a, b) => b.size - a.size).slice(0, MOST);
let before = 0, after = 0; const out = [];
for (const { f } of big) {
  const raw = fs.readFileSync(path.join(dir, f)), packed = zlib.brotliCompressSync(raw, { params: { [Q]: 11, [S]: raw.length } });
  if (!zlib.brotliDecompressSync(packed).equals(raw)) { console.error(`pack-scripts: ${f} does not unpack to itself`); process.exit(1); }
  before += raw.length; after += packed.length; out.push([f, packed]);
}
for (const [f, packed] of out) fs.writeFileSync(path.join(dir, f), packed);
head = `${head.trimEnd()}\n\n${MARK}\n${out.map(([f]) => `${rel}${f}\n  Content-Encoding: br\n  Vary: Accept-Encoding\n  Cache-Control: no-transform\n`).join('')}`;
fs.writeFileSync(rules, head);
console.log(`pack-scripts: ${out.length} scripts, ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB`);
