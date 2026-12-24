// Reads a menu laid out as NAME / PRICE / optional description lines (headings in capitals
// with no price after them), as many single-page menu sites print it. Used on page text that
// a person has checked against the page; prints Purday menu items as JSON.
import fs from 'node:fs';
const [file, source, retrieved] = process.argv.slice(2);
const L = fs.readFileSync(file, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const isPrice = (s) => /^\+?\d[\d\s]*\s*(DA|DZD|دج)$/i.test(s);
const caps = (s) => s === s.toUpperCase() && /[A-ZÀ-Ý]/.test(s);
const title = (s) => { const t = s.toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
const out = []; let section = null;
for (let i = 0; i < L.length; i++) {
  if (isPrice(L[i])) continue;
  if (caps(L[i]) && i + 1 < L.length && isPrice(L[i + 1])) {
    const it = { section, name: title(L[i]), price: Number(L[i + 1].replace(/[^\d]/g, '')) };
    if (L[i + 2] && !caps(L[i + 2]) && !isPrice(L[i + 2])) { it.description = L[i + 2]; i += 2; } else i += 1;
    out.push({ ...it, currency: 'DZD', source, retrieved });
  } else if (caps(L[i])) section = title(L[i]);
}
process.stdout.write(JSON.stringify(out));
