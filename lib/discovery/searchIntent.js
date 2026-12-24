// "restaurants in Chéraga", "cafés Hydra", "activités Ben Aknoun", "مطاعم الشراقة": a category word plus
// a place. The discover RPC needs every typed word in a venue's name, address or category, so the plural
// "restaurants" and the filler "in" made these return the wrong places or nothing. Here the category word
// becomes a category filter and only the remaining words are searched. A plain name search is untouched.
const CATEGORY_WORDS = [
  [/^(restaurants?|restos?|dining|food|manger|مطاعم|مطعم)$/, ['restaurant']],
  [/^(caf[eé]s?|coffees?|coffee ?shops?|salons? de th[eé]|patisseries?|pâtisseries?|مقاهي|مقهى)$/, ['cafe']],
  [/^(h[oô]tels?|hostels?|auberges?|stays?|accommodation|h[eé]bergements?|فنادق|فندق)$/, ['hotel']],
  [/^(activit[eé]s?|activities|activity|loisirs?|things to do|sorties?|أنشطة|نشاطات)$/, ['entertainment', 'sports', 'outdoor', 'culture', 'wellness']],
  [/^(nightlife|clubs?|bars?|lounges?|bo[iî]tes?|soir[eé]es?)$/, ['nightlife']],
  [/^(sports?|gyms?|fitness|salles? de sport|piscines?|pools?)$/, ['sports']],
  [/^(parcs?|parks?|jardins?|gardens?|plages?|beaches?|outdoors?|حدائق|شواطئ)$/, ['outdoor']],
  [/^(shopping|shops?|boutiques?|malls?|centres? commerciaux)$/, ['shopping']],
  [/^(mus[eé]es?|museums?|monuments?|culture|sights?|tourisme|tourism|attractions?)$/, ['culture', 'tourism']],
  [/^(agences?|voyages?|tours?|excursions?|trips?)$/, ['travel']],
];
const FILLER = new Set(['in', 'at', 'near', 'around', 'à', 'a', 'au', 'aux', 'de', 'du', 'des', 'dans', 'pres', 'près', 'vers', 'the', 'à côté de', 'في', 'ب']);
// Algiers communes, districts and complexes people search by (Latin spellings unaccented, plus Arabic).
const PLACES = /\b(alger|algiers|alger centre|sidi m.?hamed|madania|belouizdad|hussein dey|kouba|bourouba|magharia|bachdjerrah|harrach|oued smar|bab ezzouar|dar el beida|bordj el kiffan|mohammadia|bordj el bahri|marsa|ain taya|hraoua|herraoua|rouiba|reghaia|ain benian|staoueli|zeralda|cheraga|dely brahim|dely ibrahim|achour|draria|ouled fayet|biar|ben aknoun|beni messous|bouzareah|hydra|bir mourad rais|birkhadem|saoula|baba hassen|douera|khraicia|mahelma|rahmania|souidania|tessala|sidi moussa|baraki|eucalyptus|birtouta|bologhine|rais hamidou|oued koriche|bab el oued|casbah|mouradia|sidi yahia|sidi fredj|said hamdine|telemly|garden city|city center|ardis|les sablettes|sablettes)\b|الجزائر|الشراقة|حيدرة|القبة|باب الزوار|بن عكنون|الأبيار|الابيار|دالي ابراهيم|درارية|برج الكيفان|المحمدية|القصبة|باب الوادي|سطاوالي|زرالدة|عين البنيان|بئر مراد رايس|بئر خادم|بوزريعة|الحراش|حسين داي|بلوزداد|عين طاية|الرويبة|الرغاية/;
const plain = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, ' ');

const PHRASES = [['things to do', 'activities'], ['coffee shop', 'coffee'], ['salle de sport', 'gym'], ['salon de thé', 'salon de the'], ['centre commercial', 'mall'], ['centres commerciaux', 'malls']];

export function searchIntent(text, categories = null) {
  const raw = String(text ?? '').trim();
  if (!raw || (categories && categories.length)) return { text: raw || null, categories: categories ?? null };
  let s = raw.toLowerCase();
  for (const [p, r] of PHRASES) s = s.split(p).join(r);
  const words = s.split(/\s+/).filter(Boolean);
  let cats = null; const rest = [];
  for (const w of words) {
    const hit = !cats && CATEGORY_WORDS.find(([re]) => re.test(w));
    if (hit) cats = hit[1];
    else if (!FILLER.has(w)) rest.push(w);
  }
  // Only a category word ("restaurants"): keep the plain search, the RPC already matches categories.
  if (!cats || !rest.length) return { text: raw, categories: null };
  // "Zephyr Lounge" is a name, not "lounges in Zephyr": read it as category + place only when the rest
  // is a known place or the query says "in / à / near".
  const hadFiller = words.some((w) => FILLER.has(w));
  const leftover = plain(rest.join(' ')).replace(new RegExp(PLACES.source, 'g'), ' ').trim();
  if (leftover && !hadFiller) return { text: raw, categories: null }; // a name with a place in it ("Zephyr Lounge Hydra")
  if (!leftover && !rest.length) return { text: raw, categories: null };
  // The RPC searches addresses only for multi-word text, so a lone place word ("chéraga") would match
  // names alone. Sending the category's own word with it ("restaurant chéraga") keeps the address match:
  // every word must then appear in the venue's name, address or category, which the filter guarantees.
  // With several categories (activities) no single word fits all, so the place word is sent twice.
  const place = rest.join(' ');
  if (rest.length > 1) return { text: place, categories: cats };
  return { text: cats.length === 1 ? `${cats[0]} ${place}` : `${place} ${place}`, categories: cats };
}
