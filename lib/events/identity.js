// Each event's own look, decided by what it is. Pure: the same event always looks the same.
// `kind` comes from its category and the words of its own title, never from a guess about its mood.
const KINDS = [
  ['night', /\bdj\b|clubbing|night ?club|\bparty\b|dance ?floor|soir[eé]e (?:dansante|dj|électro|electro|années|disco|club|live)|after ?work|ladies night|سهرة|ديسكو/i, ['nightlife', 'party']], ['match', /\bmatch\b|\bderby\b|football|\bbasket|handball|مباراة|ماتش/i],
  ['food', /d[eé]gustation|gastronom|street ?food|brunch|cuisine|culinaire|\biftar\b|chocolat|مذاق|طبخ|إفطار/i, ['food', 'restaurant']],
  ['race', /marathon|\btrail\b|\b\d+ ?km\b|course|raid|سباق|ماراطون/i, ['sports']],
  ['book', /livre|lecture|\bbook|كتاب|قراءة/i], ['craft', /zellige|artisanat|costume|m[eé]tiers d.art|poterie|زليج|صناع/i], ['kids', /enfant|\bkids?\b|vacances|cr[eé]atif|أطفال|للطفل/i],
  ['music', /\bconcert\b|\br[eé]cital\b/i], // a concert in a theatre is a concert
  ['theatre', /th[eé][aâ]tr|مسرح/i], ['expo', /exposition|arts plastiques|galerie|\bexhibition|معرض/i], ['music', /concert|\bra[iï]\b|musi|jazz|gnawa|aroubi|chaabi|حفل|موسيق/i, ['music_event']], ['cinema', /cin[eé]ma|film|سينما/i, ['cinema']],
];
// Matches are mostly announced by the two sides alone.
const CLUBS = /\b[Vv][Ss]\.?\s|\b(?:MCA|USMA|USMH|CRB|JSK|NAHD|ESS|CSC|MCO|JSS|PAC|USB|ASO|MC|USM|CR|JS|NA|ES|CS|AS|CA|NC|RC|MO|AFC|FC)\b\s?[^-–—]*\s[-–—]\s/;
export function eventKind(ev) {
  const cat = ev?.rawCategory ?? ev?.category; const title = `${ev?.title ?? ''}`; if (cat === 'tourism' || cat === 'travel') return 'trip';
  if (cat === 'sports' && CLUBS.test(title)) return 'match';
  const hit = KINDS.find(([, re]) => re.test(title)); if (hit) return hit[0];
  return KINDS.find(([, , cats]) => cats?.includes(cat))?.[0] ?? (cat === 'festival' ? 'festival' : 'date');
}
// ground, two inks. White text holds at 4.5:1 on every ground (scripts/events-look.test.mjs).
export const LOOKS = {
  night: ['#0B0A1F', '#29D3FF', '#C04BFF'], match: ['#0E4A2B', '#F4F7F2', '#D6F24B'], food: ['#7A2E12', '#FFB454', '#FBE3C0'],
  trip: ['#7A3E1D', '#E9A15B', '#F6DDB4'], race: ['#1F3D5C', '#D6F24B', '#8FB6D9'], book: ['#4A2B3E', '#E8B4A0', '#F3E3D3'], craft: ['#0F4C5C', '#F2C14E', '#E8F1F2'],
  kids: ['#8A2F3C', '#FFD166', '#9AD9C8'], theatre: ['#5E1224', '#C9374F', '#F4C9A6'], expo: ['#2B2D42', '#EF8354', '#D9DCE8'], music: ['#170F2E', '#FF9F6B', '#B79BFF'], cinema: ['#22262E', '#E3C567', '#8D99AE'], festival: ['#6B2D5C', '#F0C808', '#F7B7A3'], date: ['#12372A', '#D6F24B', '#ADBC9F'],
};
export function hash(s) { let h = 2166136261; for (const c of String(s ?? '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function eventLook(ev) { const kind = eventKind(ev); const h = hash(ev?.id ?? ev?.title); const [ground, a, b] = LOOKS[kind]; return { kind, ground, ink: h % 2 ? a : b, accent: h % 2 ? b : a, seed: h }; }
// A concert or a club night is not shown by a daylight view of the town: a night always has its own
// look, a concert every other time (so a list of concerts still changes from one to the next).
export const ownLookOnly = (ev) => { const k = eventKind(ev); return k === 'night' || k === 'match' || (['music', 'food'].includes(k) && hash(ev?.id ?? ev?.title) % 2 === 0); };
