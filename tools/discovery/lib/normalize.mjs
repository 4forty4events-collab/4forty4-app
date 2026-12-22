// Normalisation used for matching. Nothing here changes stored values; it only builds
// comparison keys.

// Words that describe the kind of place rather than name it, in French, English and Arabic.
const GENERIC = new Set(`restaurant restaurants resto restau cafe cafes coffee cafeteria salon the de du des la le les l d el al a et and
hotel hotels residence auberge agence agences voyage voyages voyage tourisme tourism travel travels tour tours services service
pizzeria pizza fast food patisserie boulangerie glacier snack grill grillades complexe centre center club espace
مطعم مطاعم مقهى قهوة فندق وكالة وكاله سياحة سياحه اسفار أسفار السياحة الاسفار للسياحة والاسفار و لل ال محل`.split(/\s+/));

// Place words: they say where a business is, not which one it is ("Café Alger Centre").
const PLACE = new Set(`alger algiers algerie algeria dz centre center ville square place rue boulevard bd avenue cite quartier hamma port
didouche mourad grande poste`.split(/\s+/));
// Category words that sit inside names ("Sports Complex Ahmed Ghermoul").
const KIND = new Set(`sports sport complex complexe theatre musee museum cinema galerie gallery parc park jardin mosquee salle boutique shop store
market marche bar lounge burger burgers drinks drink desserts dessert tacos chawarma shawarma cuisine traditionnelle traditionnel
festif fitness gym spa hammam piscine plage beach chez`.split(/\s+/));

// Commune and neighbourhood names, added at run time from the boundaries.
export function addPlaceWords(names) {
  for (const n of names) for (const t of arabicFold(stripDiacritics(String(n).toLowerCase())).split(/[^\p{L}\p{N}]+/u)) if (t.length >= 3) PLACE.add(t);
}

export function stripDiacritics(s) {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

export function arabicFold(s) {
  return s
    .replace(/[ً-ٰٟـ]/g, '') // harakat, superscript alef, tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
}

export function nameKey(name) {
  if (!name) return '';
  const s = arabicFold(stripDiacritics(String(name).toLowerCase()))
    .replace(/[’'`´]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const all = s.split(' ').filter(Boolean);
  const toks = all.filter((t) => !GENERIC.has(t) && !PLACE.has(t) && !KIND.has(t));
  if (toks.length) return toks.join(' ');
  const noGeneric = all.filter((t) => !GENERIC.has(t));
  return (noGeneric.length ? noGeneric : all).join(' ');
}

// True when a name has nothing distinctive left once place, kind and generic words are set
// aside ("Alger", "Café du port", "Square"): name evidence is then weak.
export function weakName(name) {
  if (!name) return true;
  const s = arabicFold(stripDiacritics(String(name).toLowerCase())).replace(/[’'`´]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return !s.split(' ').some((t) => t && !GENERIC.has(t) && !PLACE.has(t) && !KIND.has(t));
}

export function tokens(name) { return new Set(nameKey(name).split(' ').filter(Boolean)); }

export function jaroWinkler(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const md = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false); const bm = new Array(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - md); j < Math.min(b.length, i + md + 1); j++) {
      if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) if (am[i]) { while (!bm[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const j = (m / a.length + m / b.length + (m - t / 2) / m) / 3;
  let p = 0; while (p < 4 && a[p] === b[p]) p++;
  return j + p * 0.1 * (1 - j);
}

// Name similarity 0..1: the better of whole-string Jaro-Winkler and token overlap.
// Containment ("Twins" in "Les Twins Restaurant") only counts when what is contained is
// distinctive: two or more words, or one word of 5+ letters. A whole-string Jaro-Winkler
// without any shared word is discounted, so "Thé Max" is not "Tounsi".
export function nameSimilarity(a, b) {
  const ka = nameKey(a); const kb = nameKey(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return weakName(a) || weakName(b) ? 0.6 : 1;
  const ta = new Set(ka.split(' ')); const tb = new Set(kb.split(' '));
  const shared = [...ta].filter((x) => tb.has(x));
  const inter = shared.length;
  const jac = inter / (ta.size + tb.size - inter);
  const small = ta.size <= tb.size ? ta : tb;
  const distinctive = small.size >= 2 || [...small][0].length >= 5;
  const contain = inter && inter === small.size && distinctive ? 0.9 : 0;
  const jw = jaroWinkler(ka, kb);
  const sim = Math.max(inter || jw >= 0.93 ? jw : jw * 0.8, jac, contain);
  return weakName(a) || weakName(b) ? Math.min(sim, 0.6) : sim;
}

// Algerian numbers to +213XXXXXXXXX; others kept as digits with +.
export function phoneKey(p) {
  if (!p) return null;
  let d = String(p).replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (d.startsWith('+213')) d = '+213' + d.slice(4).replace(/^0/, '');
  else if (/^0\d{8,9}$/.test(d)) d = '+213' + d.slice(1);
  else if (/^213\d{8,9}$/.test(d)) d = '+' + d;
  const digits = d.replace(/\D/g, '');
  return digits.length >= 8 ? d : null;
}

export function isDzMobile(k) { return !!k && /^\+213[567]\d{8}$/.test(k); }

const SOCIAL = [
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$|(^|\.)fb\.me$/, 'facebook'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)tiktok\.com$/, 'tiktok'],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'youtube'],
  [/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/, 'whatsapp'],
  [/(^|\.)linktr\.ee$|(^|\.)linkin\.bio$|(^|\.)beacons\.ai$/, 'linkhub'],
  [/(^|\.)twitter\.com$|(^|\.)x\.com$/, 'x'],
  [/(^|\.)linkedin\.com$/, 'linkedin'],
  [/(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$|(^|\.)g\.page$/, 'google'],
];

export function classifyUrl(u) {
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    const host = url.hostname.replace(/^www\.|^m\.|^web\.|^mobile\./, '').toLowerCase();
    for (const [re, kind] of SOCIAL) if (re.test(host)) return { kind, host, url: url.href };
    return { kind: 'website', host, url: url.href };
  } catch { return { kind: 'invalid', host: null, url: u }; }
}

export function domainKey(u) {
  const c = classifyUrl(u || '');
  return c.kind === 'website' ? c.host : null;
}
