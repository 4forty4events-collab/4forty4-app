// Each event's own look, decided by what it is. Pure: the same event always looks the same.
// `kind` comes from its category and the words of its own title, never from a guess about its mood.
const KINDS = [
  ['race', /marathon|\btrail\b|\b\d+ ?km\b|course|raid|سباق|ماراطون/i, ['sports']],
  ['book', /livre|lecture|\bbook|كتاب|قراءة/i], ['craft', /zellige|artisanat|costume|m[eé]tiers d.art|poterie|زليج|صناع/i], ['kids', /enfant|\bkids?\b|vacances|cr[eé]atif|أطفال|للطفل/i],
  ['theatre', /th[eé][aâ]tr|مسرح/i], ['expo', /exposition|arts plastiques|galerie|\bexhibition|معرض/i], ['music', /concert|\bra[iï]\b|musi|jazz|gnawa|aroubi|chaabi|حفل|موسيق/i, ['music_event']], ['cinema', /cin[eé]ma|film|سينما/i, ['cinema']],
];
export function eventKind(ev) {
  const cat = ev?.rawCategory ?? ev?.category; const title = `${ev?.title ?? ''}`; if (cat === 'tourism' || cat === 'travel') return 'trip';
  const hit = KINDS.find(([, re]) => re.test(title)); if (hit) return hit[0];
  return KINDS.find(([, , cats]) => cats?.includes(cat))?.[0] ?? (cat === 'festival' ? 'festival' : 'date');
}
// ground, two inks. White text holds at 4.5:1 on every ground (scripts/events-look.test.mjs).
export const LOOKS = {
  trip: ['#7A3E1D', '#E9A15B', '#F6DDB4'], race: ['#1F3D5C', '#D6F24B', '#8FB6D9'], book: ['#4A2B3E', '#E8B4A0', '#F3E3D3'], craft: ['#0F4C5C', '#F2C14E', '#E8F1F2'],
  kids: ['#8A2F3C', '#FFD166', '#9AD9C8'], theatre: ['#5E1224', '#C9374F', '#F4C9A6'], expo: ['#2B2D42', '#EF8354', '#D9DCE8'], music: ['#3B1F5B', '#FF9F6B', '#CDB4F0'], cinema: ['#22262E', '#E3C567', '#8D99AE'], festival: ['#6B2D5C', '#F0C808', '#F7B7A3'], date: ['#12372A', '#D6F24B', '#ADBC9F'],
};
export function hash(s) { let h = 2166136261; for (const c of String(s ?? '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function eventLook(ev) { const kind = eventKind(ev); const h = hash(ev?.id ?? ev?.title); const [ground, a, b] = LOOKS[kind]; return { kind, ground, ink: h % 2 ? a : b, accent: h % 2 ? b : a, seed: h }; }
