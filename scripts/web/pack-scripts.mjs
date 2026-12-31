// The last step before a deploy: compresses the big scripts as far as Brotli goes. Cloudflare compresses in passing, quickly
// and badly (the main script: 615 KB, against 483 KB here). It passes a file already compressed straight on to browsers that
// ask for Brotli and unpacks it for anyone else (checked on a preview, 31 Dec 2026).
//   - One rule per exact file, never a folder: a missing file is answered with the app's page, which must not be labelled
//     as compressed.
//   - After the secret scan, which cannot read compressed files. `npm run scan:web` does both, in that order.
//   - The release before this one stays whole. For a while after a publish Cloudflare still hands out the old page, and people
//     have it open; without the old rules its scripts arrived packed and unlabelled and the page stuck on "Loading" (seen
//     live twice on 31 Dec 2026). So its scripts and their rules are carried along, from dist-local/last-release, which
//     scripts/web/keep-release.mjs fills after a production deploy.
// Usage: node scripts/web/pack-scripts.mjs [distDir=dist] [previousDir=dist-local/last-release]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dist = path.resolve(process.argv[2] ?? 'dist'), rel = '/_expo/static/js/web/', dir = path.join(dist, rel), rules = path.join(dist, '_headers');
const MARK = '# Packed by scripts/web/pack-scripts.mjs';
const MOST = 40; // Pages reads at most 100 rules, and the release before needs its own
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
const last = path.resolve(process.argv[3] ?? 'dist-local/last-release'), kept = [], lastDir = path.join(last, rel), have = new Set(fs.readdirSync(dir)); let plain = 0;
if (!fs.existsSync(lastDir)) console.warn(`pack-scripts: NO PREVIOUS RELEASE in ${last}: people on the old page may get stuck while this is published`);
else {
  const text = fs.readFileSync(path.join(last, '_headers'), 'utf8'), wasPacked = new Set([...text.split('# Kept from the release before')[0].matchAll(/^(\/_expo\/\S+\.js)\r?\n  Content-Encoding: br/gm)].map((m) => path.basename(m[1])));
  // Only that release's own files: what it carried from the one before it is left behind.
  const older = new Set([...(text.split('# Kept from the release before')[1] ?? '').matchAll(/([\w-]+\.js)/g)].map((m) => m[1]));
  for (const f of fs.readdirSync(lastDir)) if (f.endsWith('.js') && !have.has(f) && !older.has(f)) { fs.copyFileSync(path.join(lastDir, f), path.join(dir, f)); if (wasPacked.has(f)) kept.push(f); else plain += 1; }
}
const rule = (f) => `${rel}${f}\n  Content-Encoding: br\n  Vary: Accept-Encoding\n  Cache-Control: no-transform\n`;
head = `${head.trimEnd()}\n\n${MARK}\n${out.map(([f]) => rule(f)).join('')}${kept.length || plain ? `\n# Kept from the release before (${plain} more need no rule)\n${kept.map(rule).join('')}` : ''}`;
const count = (head.match(/^(\/|https:)\S*$/gm) ?? []).length; if (count > 100) { console.error(`pack-scripts: ${count} rules, Pages reads 100`); process.exit(1); }
fs.writeFileSync(rules, head);
console.log(`pack-scripts: kept from the release before: ${kept.length} packed, ${plain} plain; ${count} rules in all`);
console.log(`pack-scripts: ${out.length} scripts, ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB`);
