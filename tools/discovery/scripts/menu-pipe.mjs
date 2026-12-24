// Turns a menu transcribed by hand from the business's own menu photos into Purday menu items.
// One line per item: name|price|description, where price may be several sizes "500/1000/1500"
// (labelled by --sizes "Simple,Semi,Mega"); "#Heading" starts a section. Nothing is inferred:
// a line without a price keeps no price.
//   node scripts/menu-pipe.mjs <file.txt> <source url> <YYYY-MM-DD> [--sizes "A,B,C"] > items.json
import fs from 'node:fs';
const [file, source, retrieved] = process.argv.slice(2);
const si = process.argv.indexOf('--sizes');
const sizes = si > 0 ? process.argv[si + 1].split(',') : [];
const out = []; let section = null;
for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line) continue;
  if (line.startsWith('#')) { section = line.slice(1).trim(); continue; }
  const [name, price, description] = line.split('|').map((s) => s?.trim());
  const it = { section, name };
  if (price) {
    const ps = price.split('/').map(Number);
    if (ps.some((n) => !Number.isFinite(n))) throw new Error(`bad price: ${line}`);
    it.price = ps[0];
    if (ps.length > 1) {
      if (ps.length !== sizes.length) throw new Error(`sizes do not match: ${line}`);
      it.variants = ps.map((p, k) => ({ size: sizes[k], price: p }));
    }
  }
  const sizeText = it.variants ? it.variants.map((v) => `${v.size} ${v.price} DA`).join(' · ') : null;
  const desc = [description, sizeText].filter(Boolean).join(' — ');
  if (desc) it.description = desc;
  out.push({ ...it, currency: 'DZD', source, retrieved });
}
process.stdout.write(JSON.stringify(out));
