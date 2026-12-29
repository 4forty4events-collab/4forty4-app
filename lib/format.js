// Display formatting helpers.

// Text copied from web pages sometimes arrives with its HTML codes still in it, now and then
// coded twice ("&amp;amp;"). People see the character, never the code. Nothing else changes.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ecirc: 'ê', ocirc: 'ô', euro: '€' };
export function plain(text) {
  if (text == null || !String(text).includes('&')) return text; let s = String(text);
  for (let i = 0; i < 3; i += 1) {
    const next = s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (all, c) => { if (c[0] !== '#') return NAMED[c.toLowerCase()] ?? all; const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1)); return n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; });
    if (next === s) break; s = next;
  }
  return s;
}

// The map's own grid code ("Q3P5+62J, Rue …") stands in many addresses. A machine reads it, a person or a
// driver does not: what is left is the street and the town. Shown only; the stored address is not touched.
const GRID = /(^|[\s,(])[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}(?=$|[\s,)])[\s,]*/gi;
export function streetAddress(text) {
  if (!text) return text ?? null;
  return plain(String(text)).replace(GRID, '$1').replace(/^[\s,]+|[\s,]+$/g, '') || null;
}

// "Algiers Metro" was an importer's name for a wide circle, given even to places in Oran. The town is read
// from the address instead ("…, Baraki 16000, Algeria"), and left out when the address does not say.
export function townOf(city, address) {
  if (city !== 'Algiers Metro') return city;
  const parts = (streetAddress(address) ?? '').split(',').map((x) => x.replace(/\b\d{5}\b/, '').trim()).filter((x) => x && x !== 'Algeria');
  return parts.length ? parts[parts.length - 1] : null;
}

// Turn a raw, address-heavy venue name into a clean card title.
// e.g. "Mohammadia rue de Djurdjura Public Garden 36.73,3.16" -> "Mohammadia Public Garden".
// Strips street designations, house numbers, and trailing coordinate blobs, then
// caps length. Falls back to the original if cleanup would leave nothing useful.
export function formatVenueTitle(raw) {
  if (!raw) return raw;
  const original = plain(String(raw)).trim();
  let s = original;

  // If the name IS essentially a street/address (starts with a designator), don't
  // gut it to a fragment -- just tidy + cap it.
  if (/^(rue|avenue|ave|route|boulevard|blvd|cité|cite|lotissement|lot|residence|résidence)\b/i.test(original)) {
    s = original.replace(/\s{2,}/g, ' ').trim();
    return s.length > 44 ? s.slice(0, 44).replace(/\s+\S*$/, '').trim() + '…' : s;
  }

  // trailing "lat,long" blobs (comma-separated decimal pair) and anything after
  s = s.replace(/[,\s-]*\b\d{1,3}\.\d{2,}\s*,\s*\d{1,3}\.\d{2,}\b.*$/g, '');
  // house/street numbers like "n 12", "no 12", "n° 12"
  s = s.replace(/\bn[°o]?\.?\s?\d+\b/gi, ' ');
  // street designator + the following street-name token (longest alternatives first)
  s = s.replace(
    /\b(rue de la|rue de|rue du|rue|avenue de|avenue|ave|route nationale|route de|route|boulevard|blvd|lotissement|residence|résidence|cité|cite|lot)\b\.?\s+[A-Za-zÀ-ÿ0-9'’.-]+/gi,
    ' ',
  );

  // collapse whitespace + trim stray punctuation
  s = s.replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').trim();
  if (!s || s.length < 3) s = original;

  if (s.length > 44) s = s.slice(0, 44).replace(/\s+\S*$/, '').trim() + '…';
  return s;
}
