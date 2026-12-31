// What a place offers a person, and how we know. Pure.
//
// The planner used to know a place by its category alone, so a mosque, a monument and a view over
// the bay were all "tourism". Here a place has traits, and every trait remembers its evidence:
//   source  its own site, a named source, or a written description says so  (venues.moments, description)
//   name    words in its own name
//   kind    only its category
// A trait nobody states is missing, never guessed: no place is ever called romantic, cosy or quiet
// because we would like it to be. What is not known about a stop is said on the plan.
import { GAMES, nightKind } from '../time/dayParts';

const SURE = { source: 1, name: 0.8, kind: 0.3 };
const WORDS = {
  view: /\bvues?\b|\bview(point)?s?\b|panoram|belv[eé]d[eè]re|\bsky\b|rooftop|corniche|t[eé]l[eé]ph[eé]rique|t[eé]l[eé]cabine|منظر|إطلالة/i,
  sea: /\bplages?\b|\bbeach|\bport\b|marina|corniche|front de mer|sea ?front|sablette|\bcap\b|\bphare\b|lighthouse|\bbaie\b|\bbay\b|harbou?r|waterfront|promenade.*mer|شاطئ|الواجهة البحرية|ميناء/i,
  garden: /\bjardins?\b|\bgardens?\b|botani|palmeraie|oas(is|es)\b|حديقة|بستان/i,
  nature: /for[eê]t|forest|cascade|waterfall|\bgorges?\b|\bmont\b|montagne|mountain|\bpic\b|\bpeak\b|parc national|national park|\blac\b|\blake\b|grotte|\bcaves?\b|\bdunes?\b|شلال|غابة|جبل/i,
  historic: /palais|palace|\bdar\b|\bvilla\b|casbah|kasbah|mausol|\bruin|romain|roman\b|antique|ancient|histori|\bfort\b|citadel|bastion|ksar|cath[eé]dral|basilique|basilica|m[eé]dersa|madrasa|minaret|قصر|قصبة|دار /i,
  art: /galerie|gallery|\barts?\b|beaux-arts|mus[eé]e|museum|رواق|متحف/i,
  show: /th[eé][aâ]tre|theat(er|re)|op[eé]ra|cin[eé]ma(?!th)|cinemas\b|concert|philharmoni|مسرح|سينما/i,
  play: /escape ?(room|game)|\bl.?escape\b|karting|bowling|laser|paint ?ball|billard|rage room|accrobranche|\bquad\b|\bkayak|plong[eé]e|horse|[eé]quit/i,
  make: /atelier|workshop|poterie|pottery|c[eé]rami|artisan|craft|حرف|صناعات تقليدية/i,
  kids: /enfants?\b|\bkids?\b|\bchild|\bdino|\bmanou\b|jump|pirates?\b|attraction|amusement|man[eè]ge|\bzoo(logique)?\b|\bpark?c? familial|family (park|garden)|playground|aire de (d[eé]tente et de )?jeux|كيدي|كيدز|ألعاب|أطفال|تسلية|teri park|kiffan|dream park|setifis|aqua(park|fort)/i,
};
const IN_TEXT = { view: /\bviews?\b|\bvues?\b|overlook|surplomb|panoram|domin(e|ant|ating)\b/i, sea: /\bsea\b|\bmer\b|\bbay\b|\bbaie\b|coast|c[oô]te\b|mediterran|m[eé]diterran/i, garden: /\bgardens?\b|\bjardins?\b/i, historic: /histori|ancient|antique|\b1[0-9]00s\b|century|si[eè]cle|roman\b|romain|ottoman/i, art: /\bart\b|paintings?|peinture|mosa[iï]c|mosa[iï]que|exhibit|exposition/i, nature: /forest|for[eê]t|mountain|montagne|waterfall|cascade/i };
const WORSHIP = /mosqu[eé]e|\bmosque\b|masjid|\bdj?ama[aâ]?\b|\bjama\b|zaou[iï]a|mausol[eé]e de sidi|جامع|مسجد|زاوية/i;
const SOLEMN = /martyr|m[eé]morial|\bprison\b|moudjahid|\barmy\b|arm[eé]e|cimeti|cemetery|st[eè]le|protection civile|tomb(e|eau)?\b|شهيد|شهداء/i;
const FAST = /burger|tacos?\b|kebab|ch?awarma|shawarma|\bsnack|fast ?food|pizz|sandwich|street ?food|fried|chicken|poulet|\bkfc\b|food plus|hot ?dog|crousty|broche|grillade|برڨر|شاورما|دجاج/i;
const PLAIN = /\b(place|square|placette|rond-point|esplanade|cit[eé])\b|ساحة/i;
const DULL = /centre national|centre alg[eé]rien|\bcnca\b|direction|association|f[eé]d[eé]ration|simulator|simulateur|arcade|salle de jeux|game ?zone|gaming|planet gaming|supermarch|centre commercial|\bmall\b|المركز التجاري|bk sports|sports? club/i;
const SMOKE = /chicha|shisha|hookah/i;

const memo = new WeakMap();
// -> { has: { view: 'source', … }, worship, solemn, fast, plain, dull, smoke }
export function traitsOf(p) {
  if (memo.has(p)) return memo.get(p);
  const name = p.title ?? p.name ?? ''; const text = p.description ?? ''; const m = p.moments ?? {}; const cat = p.category; const has = {}; const put = (k, how) => { if (!has[k] || SURE[how] > SURE[has[k]]) has[k] = how; };
  for (const [k, re] of Object.entries(WORDS)) if (re.test(name)) put(k, 'name');
  for (const [k, re] of Object.entries(IN_TEXT)) if (text && re.test(text)) put(k, 'source');
  for (const k of ['view', 'sea', 'garden', 'nature', 'historic', 'art', 'show', 'play', 'make', 'kids', 'walk', 'notable', 'local_food', 'rooftop', 'live_music', 'terrace']) if (m[k]) put(k === 'rooftop' ? 'view' : k === 'live_music' ? 'show' : k, 'source');
  if (cat === 'culture' && !Object.keys(has).some((k) => ['historic', 'art', 'show'].includes(k))) put('historic', 'kind');
  if (cat === 'outdoor' && !Object.keys(has).length) put('garden', /\bpar[ck]s?\b/i.test(name) ? 'name' : 'kind');
  if (cat === 'music_event') put('show', 'source'); if (p.kind === 'event' && cat === 'culture') put('show', 'kind');
  if (['restaurant', 'cafe', 'nightlife', 'shopping', 'sports'].includes(cat)) for (const k of ['garden', 'nature', 'historic', 'art', 'show', 'kids', 'make', 'sea']) if (has[k] === 'name') delete has[k]; // "Café du Théâtre" is a café, "Le Jardin" a restaurant
  if (['entertainment', 'wellness'].includes(cat) && has.historic === 'name') delete has.historic; // a play centre called "palace"
  if (cat === 'nightlife' && ['rooftop', 'live_music'].includes(nightKind(p)?.kind)) put(nightKind(p).kind === 'rooftop' ? 'view' : 'show', nightKind(p).from === 'source' ? 'source' : 'name');
  { const nk = nightKind(p); if (nk && !['cinema', 'bowling', 'billiards'].includes(nk.kind) && !(nk.from === 'category' && /th[eé]\b|traiteur|vitamine|\bvert\b/i.test(name))) put('night', nk.from === 'source' ? 'source' : nk.from === 'name' ? 'name' : 'kind'); else if (nk && nk.kind !== 'cinema') put('play', 'name'); }
  const out = { has, worship: WORSHIP.test(name), solemn: SOLEMN.test(name), fast: FAST.test(name), plain: PLAIN.test(name) && !has.view && !m.notable, dull: !has.play && (DULL.test(name) || GAMES.test(name)), smoke: SMOKE.test(name), stage: p.kind !== 'event' && !m.show && /th[eé][aâ]tre|theat(er|re)|op[eé]ra|conservatoire|\bhall\b|مسرح/i.test(name) && !/movie|cin[eé]ma|romain|roman/i.test(name) && ['culture', 'entertainment'].includes(cat) };
  memo.set(p, out); return out;
}
export const sureOf = (how) => SURE[how] ?? 0;
// A road into the hills is slower than the distance says.
export const winding = (p) => p?.category === 'outdoor' && !!traitsOf(p).has.nature;
