// A sentence, in English, French, Arabic or the mix people really type, read into choices the
// person can see and take back. Pure: no network, no AI, no clock of its own.
//
// It never guesses in silence. Every choice it makes is returned as a chip; every word it did
// not use is returned in `rest`; every wish Purday holds no facts about (quiet, wifi, parking…)
// is returned in `unknown`, so the screen can say so instead of pretending to have checked.
import { AREAS, SPOTS } from './areaList';

const DIAC = /[\u0300-\u036f\u064b-\u0652\u0670\u0640]/g;
export const fold = (s) => ` ${String(s ?? '').toLowerCase().normalize('NFC').replace(/thé(s?)(?![\p{L}])/gu, 'tea') // before the accent goes and it becomes English "the"
  .normalize('NFD').replace(DIAC, '').normalize('NFC')
  .replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/œ/g, 'oe')
  .replace(/(\d)[ .,\u00a0\u202f](?=\d{3}(\D|$))/g, '$1').replace(/(\d{1,2})\s?[:h]\s?(\d{2})(?!\d)/g, '$1h$2').replace(/['’`´]/g, ' ').replace(/[^\p{L}\p{N}%&+]+/gu, ' ').trim()} `;

// Arabic glues "the", "and", "in", "for" to the word after it.
const AR = '(?:و|ب|ف|ل|ك)?(?:ال|ل)?';
// The longest wording first, so "coffee shop" is not read as "coffee" and a "shop".
const split = (src) => { const out = []; let depth = 0; let w = ''; for (const c of src) { if (c === '(') depth += 1; if (c === ')') depth -= 1; if (c === '|' && !depth) { out.push(w); w = ''; } else w += c; } return [...out, w].sort((a, b) => b.length - a.length); };
const has = (src) => new RegExp(` (?:${split(src).map((w) => (/^[\u0600-\u06ff]/.test(w) ? AR + w.replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و') : w)).join('|')})(?= )`, 'u');

// What someone can ask to go to. `cats` is where such places are filed; `name` is what in a
// place's own name shows it is one. No `name`: the category is the evidence.
export const WANTS = {
  pizza: { cats: ['restaurant', 'cafe'], say: 'pizzas?|pizzerias?|بيتزا', name: /pizz|بيتزا/, dish: /pizz/ },
  burger: { cats: ['restaurant', 'cafe'], say: 'burgers?|hamburgers?|برغر|همبرغر', name: /burger|برغر/, dish: /burger/ },
  sushi: { cats: ['restaurant'], say: 'sushis?|japonais|japanese|asian|asiatique|سوشي', name: /sushi|asia|wok|tokyo|japon|سوشي/, dish: /sushi|maki/ },
  fish: { cats: ['restaurant'], say: 'fish|seafood|poissons?|poissonnerie|fruits? de mer|crevettes?|sardines?|سمك|حوت', name: /poisson|fish|crevette|marin|sardine|pecheur|pecherie|سمك|حوت/, dish: /poisson|crevette|calamar|saumon|sardine/ },
  grill: { cats: ['restaurant'], say: 'grills?|grillades?|bbq|barbecue|meat|viandes?|steaks?|kebabs?|chawarma|shawarma|brochettes?|مشوي|شواء|شواية|شوارما', name: /grill|brais|kebab|chawarma|shawarma|steak|viande|brochette|مشوي|شوا|شوارما/, dish: /grill|steak|entrecote|brochette|viande/ },
  traditional: { cats: ['restaurant'], say: '(?:traditional|typical|authentic)(?: food| restaurants?)?|(?:eat |manger )local|traditionnel(?:le)?s?|algerian(?: food| cuisine| dishes)?|cuisine algerienne|couscous|chorba|chakhchoukha|rechta|local food|اكل تقليدي|ماكله تقليديه|الماكله التقليديه|تقليدي|تقليديه|كسكس|شعبي', name: /tradition|couscous|chorba|dar |djenina|casbah|شعبي|تقليدي/, dish: /couscous|chorba|rechta|chakhchoukha|tajine|chekhchoukha/ },
  italian: { cats: ['restaurant'], say: 'italian|italien(?:ne)?|pasta|pates|ايطالي', name: /pizz|ital|pasta|napoli|roma|milano|trattoria/, dish: /pate|pasta|lasagne|spaghetti|penne/ },
  sweet: { cats: ['cafe', 'restaurant'], say: 'ice creams?|glaces?|glacier|desserts?|cakes?|gateaux?|patisseries?|pastr(?:y|ies)|crepes?|gaufres?|waffles?|something sweet|sucre|حلويات|مثلجات', name: /patiss|glac|ice cream|crep|gaufre|waffle|sweet|choco|حلوي|مثلج|gelat/, dish: /crepe|gaufre|glace|tiramisu/ },
  breakfast: { cats: ['cafe', 'restaurant'], say: 'breakfasts?|brunch|petit dejeuner|petit dej|فطور(?: الصباح)?', slot: 'cafe', part: 'morning' },
  lunch: { cats: ['restaurant'], say: 'lunch|dejeuner|dejeune|غداء|نتغداو|نتغدي', slot: 'meal', part: 'midday' },
  dinner: { cats: ['restaurant'], say: 'dinner|diner|dine|souper|supper|عشاء|نتعشاو|نتعشي', slot: 'meal', part: 'evening' },
  coffee: { cats: ['cafe'], say: 'coffees?|cafes?|coffee ?shops?|cappuccino|espresso|tea ?rooms?|salons? de tea|tea|qahwa|kahwa|9ahwa|n(?:a|e)?chr(?:o|e)?b(?:ou|o)?(?: (?:haja|cafe|kahwa|9ahwa|qahwa))?|نشرب|نشربو|قهيوه|قهوه|مقهي|مقاهي|كافيه|شاي', slot: 'cafe' },
  food: { cats: ['restaurant'], say: 'restaurants?|restos?|food|eat|eating|manger?|mangeons|bouffe|bouffer|repas|meal|a bite|makla|mekla|nakl(?:o|ou|u)|nekl(?:o|ou)|nakoul|nakel|taa?m|resto|نعسكر|مطعم|مطاعم|ماكله|ناكل|ناكلو|اكل', slot: 'meal' },
  museum: { cats: ['culture', 'tourism'], say: 'museums?|musees?|متحف|متاحف', name: /mus(?:ee|eum)|bardo|متحف/, wide: true },
  gallery: { cats: ['culture', 'entertainment'], say: 'art galler(?:y|ies)|galler(?:y|ies)|galeries?|art|معرض فني', name: /galeri|gallery|\bart\b|\barts\b|expo/ },
  monument: { cats: ['culture', 'tourism'], say: 'monuments?|historic(?:al)?(?: places?| sites?)?|histori(?:que|c)s?|histoire|history|heritage|patrimoine|sights?|sightseeing|landmarks?|palais|palaces?|forts?|ruins?|ruines?|visit|visiter|visites?|tourist(?:y|ic|ique|iques)?|attractions?|معالم|اثار|تاريخي|تاريخ|قصر|سياحي|سياحيه', name: /palais|fort|bastion|citadelle|monument|memorial|maqam|casbah|dar |mosque|djama|basilique|cathedrale|notre dame|ruine|tombeau|قصر|مقام|حصن/, wide: true },
  culture: { cats: ['culture', 'tourism'], say: 'cultur(?:e|al|el|elle|els|elles)|ثقاف(?:ه|ي|يه)' },
  library: { cats: ['culture', 'shopping', 'education'], say: 'librar(?:y|ies)|bibliotheques?|book ?shops?|book ?stores?|librairies?|livres?|books?|مكتبه|كتب', name: /librair|book|livre|biblioth|مكتبه/ },
  view: { cats: ['restaurant', 'cafe', 'nightlife', 'outdoor', 'tourism'], say: '(?:a |the |une |la |nice |good |great |belle |beautiful |sea |city |rooftop )*(?:views?|vues?)(?: (?:of|on|sur|de) (?:the |la |le )?(?:sea|mer|city|ville|bay|baie))?|panorama(?:s|ic|ique)?|overlooking (?:the )?(?:sea|bay|city)|sunsets?|coucher(?: (?:de|du))? soleil|night views?|vue de nuit|ghoroub|overlooks?|scenic|اطلاله|منظر|مناظر|غروب', name: /panoram|belveder|\bvue\b|\bview|terrasse|rooftop|sky|notre dame d.?afrique|maqam|memorial|corniche|promenade|balcon|sablette/, moment: ['view', 'rooftop'] },
  rooftop: { cats: ['restaurant', 'cafe', 'nightlife', 'hotel'], say: 'roof ?tops?|sky ?bars?|toits?|terrasses?|terraces?|روفتوب|تراس', name: /roof ?top|terrasse|terrace|\bsky\b/, moment: ['rooftop'] },
  park: { cats: ['outdoor', 'tourism', 'entertainment'], say: 'parks?|parcs?|gardens?|jardins?|green spaces?|espaces? verts?|picnics?|pique ?niques?|حديقه|حدائق|منتزه', name: /parc|park|jardin|garden|foret|forest|bois|حديق|منتزه|غاب/ },
  beach: { cats: ['outdoor', 'tourism'], say: 'beach(?:es)?|plages?|seaside|(?:by |near |along )?the sea|la mer|swim(?:ming)? in the sea|baignade|bord de (?:la )?mer|lebhar|lbhar|b7ar|شاطي|شواطي|بحر', name: /plage|beach|sablette|شاطئ|شاطي|corniche|promenade/ },
  walk: { cats: ['outdoor', 'tourism'], say: '(?:a |une |nice |long )*(?:walks?|stroll|promenades?|balades?|se balader|se promener|walking)|flaner|(?:walk )?(?:near |along |by )?the water ?front|water ?front|promenade en bord de mer|ndir(?:ou)? tour|n?etm(?:e|a)ch(?:a|aw|ew)|netmechaw|n7awes|nhawes|نتمشاو|تمشي|تمشيه|نتمشي|جوله|نتجول', name: /promenade|parc|park|jardin|corniche|sablette|foret|port|place|esplanade|casbah/ },
  hike: { cats: ['outdoor'], say: 'hikes?|hiking|randonnees?|rando|trek(?:king)?|foret|forest|nature|مشي في الطبيعه|طبيعه|غابه', name: /foret|forest|bois|parc|mont|lac|reserve|nature|غاب/ },
  zoo: { cats: ['outdoor', 'entertainment', 'tourism'], say: 'zoo|animals?|animaux|حديقه الحيوانات|حيوانات', name: /zoo|animal|jardin d.?essai|ferme|حيوان/ },
  kids: { cats: ['entertainment', 'outdoor'], say: 'play ?grounds?|theme parks?|amusement parks?|parcs? d ?attractions?|manege|aire de jeux|yel3bou?|somewhere (?:for )?(?:the )?kids (?:can|to) play|kids (?:can )?play|يلعبو|العاب', name: /kids?|enfant|attraction|parc|park|manege|play|jungle|land|اطفال|العاب/ },
  cinema: { cats: ['entertainment', 'culture'], say: 'cinemas?|movies?|films?|cine|سينما|فيلم', name: /cinema|cine ?gold|cinematheque|سينما/ },
  bowling: { cats: ['entertainment', 'sports', 'nightlife'], say: 'bowling|بولينغ', name: /bowling/ },
  games: { cats: ['entertainment'], say: 'games?|gaming|jeux|arcades?|escape ?(?:rooms?|games?)|paint ?ball|karting|billard|billiards|laser ?game|playstation|ps5', name: /game|gaming|jeu|paint ?ball|escape|kart|billard|laser|playstation|\bps ?\d|cyber|vr\b/ },
  fun: { cats: ['entertainment', 'sports', 'outdoor'], say: 'fun|have fun|s amuser|amusant|entertainment|divertissement|loisirs?|activit(?:y|ies|e|es)|things? to do|something to do|quoi faire|que faire|sorties?|outings?|nzaho|nfewjo|nitfewjo|yfewjo|n?jaw|نفوجو|نزهاو|خرجه|نشاط|نشاطات|ترفيه|تسليه' },
  adventure: { cats: ['outdoor', 'entertainment', 'sports'], say: 'adventures?|adventurous|aventur(?:e|es|eux|euse)|adrenalin(?:e)?|thrill(?:s|ing)?|sensations fortes|extreme|kayak|quad|climbing|escalade|horse riding|equitation|cheval|diving|plongee|مغامره|مغامرات|فروسيه', name: /kart|paint ?ball|escape|escalad|climb|quad|equest|hippique|plong|diving|kayak|parapente|accro|aventure|adventure|trampoline|foret|forest|mont |reserve/ },
  sport: { cats: ['sports'], say: 'sports?|gyms?|fitness|workout|salles? de sport|musculation|football|tennis|padel|yoga|رياضه|قاعه رياضه' },
  pool: { cats: ['sports', 'hotel', 'wellness', 'outdoor'], say: 'swimming pools?|pools?|piscines?|nager|swim|swimming|aqua ?parks?|مسبح|مسابح', name: /piscine|pool|aqua|مسبح/ },
  hammam: { cats: ['wellness'], say: 'hammams?|bain maure|حمام|حمامات', name: /hammam|حمام/ },
  spa: { cats: ['wellness'], say: 'spas?|massages?|wellness|bien etre|soins?|relaxation|سبا|مساج', name: /\bspa\b|massage|hammam|bien.?etre|wellness/ },
  shopping: { cats: ['shopping'], say: 'shopping|(?:quelques |des |some )?achats|shops?|shop|magasins?|boutiques?|souvenirs?|تسوق|محلات|هدايا' },
  mall: { cats: ['shopping', 'entertainment'], say: 'malls?|shopping cent(?:er|re)s?|cent(?:er|re)s? commercia(?:l|ux)|مول|مركز تجاري', name: /mall|centre commercial|center|ardis|commercial|مول/ },
  market: { cats: ['shopping', 'tourism', 'culture'], say: 'markets?|marches?(?: aux? (?:legumes?|fruits?|poissons?|puces))?|souks?|سوق|اسواق', name: /march|market|souk|سوق/ },
  night: { cats: ['nightlife', 'entertainment'], say: 'night ?life|night ?clubs?|clubs?|clubbing|boites?(?: de nuit)?|soirees?|party|parties|dancing|danser|night out|cabarets?|lounges?|سهره|نسهرو|ديسكو', after: 'evening' },
  bar: { cats: ['nightlife', 'restaurant', 'hotel'], say: 'bars?|pubs?|drinks|cocktails?|beers?|biere|wine|vin|un verre', name: /\bbar\b|\bpub\b|lounge|club/, after: 'evening' },
  live: { cats: ['nightlife', 'restaurant', 'entertainment', 'culture'], say: 'live music|musique live|karaoke|jazz|موسيقي حيه', name: /karaok|piano|cabaret|jazz|live|opera/, moment: ['live_music'] },
  hotel: { cats: ['hotel'], say: 'hotels?|hostels?|auberges?|stay|sleep|dormir|hebergements?|accommodation|a room|une chambre|فندق|فنادق|نبات|مبيت', slot: 'sleep' },
  agency: { cats: ['travel'], say: 'travel agenc(?:y|ies)|agences? (?:de )?voyages?|وكاله سفر|وكالات السفر', slot: 'sleep' },
};
// Dated things. `cat` is the event's own category; trips are organised outings.
const DATED = [
  ['trip', 'day trips?|trips?|excursions?|voyages? organises?|sahara|desert|circuits?|weekend away|رحله|رحلات|صحراء|الصحراء', ['tourism', 'outdoor', 'travel']], ['concert', 'concerts?|gigs?|festivals?|حفله|حفلات|مهرجان|مهرجانات', ['music_event', 'festival']],
  ['theatre', 'theatres?|theaters?|plays|spectacles?|shows?|piece de theatre|مسرح|مسرحيه|عرض', ['culture', 'festival']], ['expo', 'exhibitions?|expos?|expositions?|vernissages?|معرض|معارض', ['culture']],
  ['race', 'marathons?|semi marathon|races?|trails?|course a pied|ماراطون|ماراثون|سباق', ['sports']], ['any', 'events?|evenements?|what s on|whats on|happening|agenda|programme|فعاليات|تظاهرات|حدث|احداث', null],
];
const NOT_HELD = [ // wishes people do have and the catalogue has no facts about
  ['quiet', 'quiet|calm|calme|calmes|tranquil(?:le|les)?|peaceful|not (?:too )?crowded|not noisy|pas de monde|loin du bruit|hadi a|hadia|hadya|rayga|raiga|هادي|هاديه|هدوء|رايقه'], ['wifi', 'wi ?fi|internet|to work|laptop|pour travailler|واي ?فاي|انترنت'], ['aircon', 'air ?con(?:ditioning|ditioned)?|a c|clim|climatis(?:e|ee|es|ation)|مكيف|مكيفه|كليماتيزور'], ['steps', '(?:stroller|pram|buggy) friendly|poussette|few steps|no stairs|sans (?:trop )?(?:marcher|escaliers)|pas (?:trop |beaucoup )?marcher|not (?:too )?much walking|ma y9drouch yemchi(?:w|ou)(?: bezaf)?|ما يكونش فيه طلوع|بلا مشي'], ['safe', 'safe|securise(?:e)?|امن|امنه'], ['parking', 'parking|car park|stationnement|موقف|باركينغ'],
  ['access', 'wheelchair|accessible|handicap(?:e|es)?|fauteuil roulant|step free|كرسي متحرك'], ['outdoorSeating', 'outdoor seating|outside tables|en terrasse|sit outside'], ['halal', 'halal|حلال'], ['vegan', 'vegan|vegetarian|vegetarien(?:ne)?|نباتي'],
  ['alcoholFree', 'no alcohol|alcohol free|sans alcool|بدون كحول'], ['cosy', 'cosy|cozy|chaleureux|intime|intimate|cute|stylish|trendy|حميمي'], ['women', 'women only|ladies|femmes|للنساء'], ['pets', 'dogs?|pets?|chiens?'],
];
const WHO = [['family', 'famil(?:y|ies|le|iale|ial)|en famille|kids?|children|child|enfants?|babies|baby|bebe|toddlers?|(?:petite )?fille de \\d+ ans|(?:petit )?garcon de \\d+ ans|drari(?: sghar)?|wlad(?:i|na)?|mes parents|my parents|walidin|walidiya|my mum|my mother|ma mere|my son|my daughter|mon fils|ma fille|parents|عائل(?:ه|ي|يه)|اطفال|طفل|طفلين|اولاد|الاولاد|ولادي|دراري|الدراري|صغار|والدين|والديا|يما'], ['date', 'first date|date|date night|premier rendez vous|en amoureux|couples?|girlfriend|boyfriend|wife|husband|my partner|ma femme|mon mari|copine|copain|fiancee?|marti|mrati|mra?ti|khatibti|rajli|sa7bti|sahbti|مرتي|راجلي|زوجتي|زوجي|خطيبتي'], ['friends', 'friends?|mates|amis?|copains|potes?|entre amis|entre copines|copines|girls|guys|filles|teen(?:ager)?s|ados?|s7ab|s7abi|s7abat|shab|shabi|sa7bi|sahbi|colleagues|collegues|اصدقاء|صحاب|صحابي'], ['solo', 'alone|by myself|solo|on my own|seule?|wahdi|wa7di|rohi|وحدي|بمفردي']];
const OCC = [['birthday', 'birthdays?|anniversaires?|عيد ميلاد'], ['celebration', 'celebrat(?:e|ion|ing)|feter|graduation|engagement|promotion|نحتفل|احتفال'], ['visitors', 'visitors?|tourists?|touristes?|first time|visiting|premiere fois|etrangers?|foreigners?|سايح|سياح|guests? from|invites|زوار|سياح|ضيوف']];
const WD = [['sunday', 'sunday|dimanche|l ?7ad|الاحد|الحد'], ['monday', 'monday|lundi|الاثنين|اثنين'], ['tuesday', 'tuesday|mardi|الثلاثاء|ثلاثاء'], ['wednesday', 'wednesday|mercredi|الاربعاء|اربعاء'], ['thursday', 'thursday|jeudi|الخميس|خميس'], ['friday', 'friday|vendredi|الجمعه|جمعه'], ['saturday', 'saturday|samedi|السبت|سبت']];
const PARTS = [['morning', 'morning|matin|matinee|this morning|ce matin|صباح|الصباح|صباحا', 9 * 60 + 30], ['afternoon', 'afternoon|apres midi|aprem|l?3chiya|العشيه|عشيه|بعد الظهر|عصر', 14 * 60 + 30], ['midday', 'noon|midday|midi|ظهر|منتصف النهار', 12 * 60 + 30], ['evening', 'evening|early evening|soir|en soiree|مساء', 18 * 60 + 30], ['tonight', 'tonight|ce soir|cette nuit|night|nuit|late|late night|tard|هذه الليله|الليله|ليلا|ليل|هاد الليل|بالليل|في الليل|lyla|fellil|f lil|متاخر', 20 * 60 + 30]];
// How it should feel. These change the order of the answers, never what a place is said to be: nobody
// from Purday has judged a room's mood, so they lean on the kind of place and its own name.
const MOODS = [
  ['romantic', 'romantic|romantique|intimate|intime|رومانسي|رومانسيه'], ['beautiful', 'aesthetic|aesthetics|esthetique|beautiful|beautifully|instagram(?:mable)?|insta|photogenic|photogenique|pretty|prendre (?:des |de belles )?photos|(?:take |good )?(?:photos?|pictures|pics|photography)|joli(?:e|s|es)?|chab(?:a|ba)?|جميل|جميله|تصوير|صور|شابه'],
  ['chic', 'chic|luxur(?:y|ious)|luxe|luxueux|premium|upscale|fancy|classy|high end|haut de gamme|elegant(?:e)?|raffine|فاخر|فاخره|راقي|راقيه'], ['unusual', 'unusual|original(?:e|es|ity)?|insolite|unique|hidden (?:gems?|places?|spots?)|secret|off the beaten (?:path|track)|tourists (?:might |often )?(?:overlook|miss)|different|pepites?|hors des sentiers battus|غريب|غير معروف|مختلف'],
  ['social', 'meet (?:new )?people|meeting people|make (?:new )?friends|social|sociable|rencontrer (?:du monde|des gens|de nouvelles personnes)|faire des rencontres|discuter|chat|nt3arfo|نتعرفو|نتعرف علي ناس'], ['lively', 'lively|animee?s?|vibrant|energetic|fun vibe|festif|festive|حيوي'],
];
const INDOOR = 'indoors?|inside|a l interieur|a l abri|sans rester dehors|not outside|bla ma n(?:e)?b9aw (?:l?barra)|il pleut|pleut|pluie|pluvieux|rain(?:s|ing|y)?|chte|chta|snow(?:ing)?|(?:really |too |very |so )?hot(?: today| outside)?|heatwave|canicule|(?:trop |tres )?chaud|skhana|froid|cold|بلا ما نقعدو برا|داخل|الشتا|شتا|شتاء|مطر|سخانه|برد';
const OUTDOOR = 'outdoors?|outside|open air|(?:en )?plein air|dehors|en exterieur|sortie naturelle|sunny|beau temps|il fait (?:super |tres )?beau|barra|لبرا|برا|في الهواء';
const MOVE = [['transit', '(?:public |by )?transport(?:s|ation)?(?: en commun| public| publics)?|by (?:bus|metro|tram|train)|en (?:bus|metro|tram|train)|metro|tramway|tram|sans voiture|without a car|no car|ma3ndi(?:ch|sh) (?:tomobile|loto)|بلا طونوبيل|بدون سياره|حافله|ميترو'], ['foot', 'on foot|a pied|walkable|within walking distance|3la rejlin|علي رجلينا'], ['car', 'by car|have a car|en voiture|avec voiture|driving|بالسياره|بالطونوبيل']];

const FILL = new Set(('i im we us me my our you a an the to for of in at on and or with some any is are be it its this that there near nearby around place places somewhere something where what which want wanna need looking look find show give go going get have like love would could can please good nice best great cool really very not too much city town area people person persons then after afterwards before by from do did take make let s m d ll re best top open now '
  + 'should visit see today algiers alger algeria algerie win nakoul naklou nroh nrohou mli7a mliha f fi wach ndirou kayen 3andi b7al either or other another things stuff out tour '
  + 'abroad them take sahara desert mangent mangeons boire voir aimerais aimerait aime aimons envie faut peut peux peuvent hello bonjour salut svp merci please thanks journee '
  + 'suggest chill over tonight visiting two three few hours while preferably preferable possible possibly maybe possibly without spending explore interesting relax relaxed relaxing spot spots anything atmosphere atmospheres vibe vibes hang try grab staying followed friendly free they their who when then into turns transitions transition ends end ending finish finishing start starting day days whole full long short combination combine activities mix idea overall don loud music tight student university school work kids child adults group couple also just real each other special perfect amazing lovely decent proper little bit quite sort suggestions recommend help choose experience experiences thing visit visitors spend '
  + 'prendre bons bonnes enfants authentiques envies 18h 19h suis etes sommes cet ces deux trois mais si aussi entre ambiance rester possible possibles autres autre chose simple loin long temps toute tout tous premier premiere plutot besoin travail cours etudiant etudiante etudiants ans petite petit fille garcon petits marcher proposez propose decouvrir profiter occuper pendant vacances finir finit commencer chacune chacun total sans depenser beaucoup depasser quelques truc trucs arrive arrivons fait hier detendre reposer asseoir lire ages agee parents soeur frere cousins '
  + 'nroho nhebch chaba ana hna rani rana raki kol wahed had hab habin 7ab 7abin n7ab n7ebou nheb bghit n9der n9dro n9adro nkharej nkharjo nkhorjo ndir ndirou ndirouh ndekhlou nabda nebda blasa blassa lblasa chi chwia chwiya bark w wela wla wella m3a ma3a bihom fiha fih bach bech kifach chkoun bezaf mli7 mlih mli7a makan bla barra qrib 9rib ba3d mba3d 9bel lil lyoum saha khoya haja nafs dima netfarjo nktachef yfootech mel khdma kharjet dzayer nrawho nro7 nrohou njibo saha3 '
  + 'مرتي للصغار قويه غاليه ونبدل ونشوف ونشوفو ونجرب ومكان بميزانيه راني رانا نقدر نقدرو حنا جماعه عندنا عندي فيها فيه نديروه نديروها ونلقاو نبدل الجو ميزانيه لكل واحد ما وما بزاف حاجه مكان مليحه اقترح تقترحو نشوف نشوفو نجرب نزور ندي زوج ساعتين نهار كامل نروحو تكون يكون تكونش يكونش العاصمه الجزاير '
  + 'نحوسو نديرو ندير نديرو الجزائر العاصمه يوم '
  + 'je j on nous moi mon ma mes un une des le la les l du de d a au aux et ou avec pour dans sur par pres proche autour endroit endroits lieu lieux coin quelque part chose ou quoi quel quelle est sont c ce cette ca il y veux veut voudrais voudrait cherche chercher trouver aller sortir faire bon bonne bien beau belle meilleur meilleurs meilleure super sympa tres pas trop ville quartier personne personnes ai as buy acheter passer spend real vrai vraie fast rapide quick quickly rapidement kind type idee idees idea ideas suggestion suggestions recommend recommande conseil conseille plan puis ensuite apres avant s t n qu que qui svp en chez vers '
  + 'اريد نريد نحب بغيت حاب حابين نحوس على علي في من الي الى مع و او ثم بعد قبل مكان اماكن بلاصه وين اين ماذا واش هل كاين جيد جميل مليح افضل احسن شي شيء كل هذا هذه نروح نروحو نخرج نخرجو نلقي قريب قرب جنب انا نحن لي لنا كيفاش').split(/\s+/));
const NEG = / (?:no|not|don t want|dont want|do not want|don t like|rather than|instead of|autre chose qu|plutot que|ma nhebch(?:ou)?|manhebch(?:ou)?|ma n7ebch|ma bghitch|ما نحبش|ما نحبوش|ما حابينش|without|except|but not|avoid|hate|sans|pas|pas de|pas d|sauf|eviter|بدون|بلا|ماشي|غير)(?: (?:a|any|the|de|un|une|le|la|les|l|des|simple|another|too|very|trop|in|at|near|dans|en|في))* $/;
const JOIN = /(?: (?:and )?(?:then|afterwards|after that|followed by|before)(?= )| (?:et )?(?:puis|ensuite|apres ca|suivie? d(?:e|une?)?|avant)(?= )| (?:ثم|ومن بعد|وبعدها|بعدها|من بعد)(?= ))/u;

const AND = / (?:and|et|&|و)(?= )/u; const BIG = ['coffee', 'shopping', 'culture', 'fun', 'walk']; // "tea room and bookshop" is two wishes, "book café" is one
const PLACES = Object.values(AREAS).flat().map((a) => ({ key: a.key, re: has([...new Set([a.en, a.fr, a.ar].map((n) => fold(n).trim()))].flatMap((n) => (/^ال/.test(n) ? [n.slice(2), n] : /^la /.test(n) ? [n, n.slice(3)] : /^el /.test(n) ? [n, n.replace(/^el /, 'el')] : [n])).join('|')) }));
// Places people name that are not on the list of areas: looked for in addresses and names.
const ALSO = has('garden city|bachdjerrah|bir mourad rais|birkhadem|bouzareah|draria|ain benian|rouiba|reghaia|bordj el bahri|mohammadia|said hamdine|didouche(?: mourad)?|la grande poste|grande poste|الرويبه|دراريه|بوزريعه|بئر خادم');
const NEARBY = Object.values(SPOTS).flat().map((x) => ({ ...x, re: has(x.say) }));
const EARLY = ['kids', 'adventure', 'zoo', 'mall', 'library', 'fish', 'view']; // "parc d'attractions" before "parc", "fruits de mer" before "la mer"
const compiled = [...EARLY, ...Object.keys(WANTS).filter((k) => !EARLY.includes(k))].map((key) => ({ key, re: has(WANTS[key].say) })); const D = DATED.map(([k, s, c]) => [k, has(s), c]); const list = (x) => x.map(([k, s, v]) => [k, has(s), v]); const [NH, WH, OC, DAYS, PT, MO, TR] = [NOT_HELD, WHO, OCC, WD, PARTS, MOODS, MOVE].map(list); const IN = has(INDOOR); const OUT = has(OUTDOOR);
const ASK = has('plan|plans|itinerary|itineraire|organis(?:e|er|ez)|(?:full|whole|entire) day|day out|full day out|toute la journee|journee (?:entiere|complete)|combination|combinaison|transitions?|turns into|from afternoon to evening|puis la soiree|nhar kamel|نهار كامل|يوم كامل|خطه|برنامج');
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, dix: 10 };

// text -> { wants, avoid, dated, area, place, near, open, free, cheap, budget, people, who,
//           occasion, date, part, start, hours, unknown, rest, steps, concepts }
export function understand(text, { now = new Date(), market = 'DZ' } = {}) {
  let s = fold(text); const out = { wants: [], avoid: [], dated: null, area: null, notArea: null, place: null, altArea: null, near: false, moods: [], setting: null, transport: null, planned: false, total: null, words: 0, open: false, free: false, cheap: false, budget: null, people: null, who: null, occasion: null, date: null, part: null, start: null, hours: null, unknown: [], rest: [], steps: [], concepts: 0 };
  if (!s.trim()) return out; out.words = s.trim().split(/\s+/).length; out.planned = ASK.test(s.replace(/ (?:un |des )?bons? plans?(?= )/g, ' ')); if (/ day out | jour(?:nee)? entier| from morning /.test(s)) out.hours = 9;
  s = s.replace(/ free (?=(?:afternoon|evening|morning|day|time|weekend|today|tomorrow|tonight) )/g, ' ').replace(/ dely (?:brahim|ibrahim)(?= )/g, ' dely ibrahim').replace(/ usthb(?= )/g, ' bab ezzouar').replace(/ (?:pas (?:de |d )?(?:\S+ )?trop bruyante?s?|(?:not|nothing) (?:too )?(?:loud|noisy)|no loud music|sans (?:trop de )?bruit)(?= )/g, ' calme ')
    .replace(/ (?:w |و)?(?:ma ?(?:t)?kon(?:ch|sh)|متكونش|ما تكونش|ما يكونش) (?:ghali(?:a|ya)?|غاليه?|غالي)(?: (?:bezaf|بزاف))?(?= )/g, ' pas cher ').replace(/ (?:sans (?:trop )?depenser(?: beaucoup| trop)?|without spending (?:too )?much|on a tight (?:student )?budget|tight (?:student )?budget|student budget|budget etudiant|ma ?3andi(?:ch|sh) (?:budget kbir|drahem)|pas trop chere?s?)(?= )/g, ' pas cher ')
    .replace(/ (?:after (?:work|university|uni|school|class(?:es)?)|apres (?:le |les )?(?:travail|cours|boulot)|(?:kharjet )?mel khdma)(?= )/g, ' 17h30 ');
  s = s.replace(/ (?:a )?night (life|clubs?|out)(?= )/g, (_, x) => (x[0] === 'c' ? ' nightclub' : ' nightlife')).replace(/ boites? de nuit(?= )/g, ' nightclub');
  const eat = (re, fn) => { const m = s.match(re); if (!m) return false; const before = s.slice(0, m.index + 1); const no = NEG.test(before); if (fn(m, no, m.index) === false) return false; s = `${s.slice(0, m.index)} \u0001${' '.repeat(Math.max(0, m[0].length - 2))}${s.slice(m.index + m[0].length)}`; out.concepts += 1; return true; };

  // Money and numbers first, so "2000 da" is not read as a year or a crowd.
  eat(/ (?:(?:under|below|less than|max(?:imum)?|up to|budget(?: of| de)?|moins de|jusqu a|pas plus de|اقل من|ميزانيه|حدود) )?(\d{2,7})(k)? ?(?:da|dzd|dinars?|usd|دج|دينار)(?= )/u, (m) => { out.budget = Number(m[1]) * (m[2] ? 1000 : 1); });
  if (out.budget == null) eat(/ (?:under|below|less than|max(?:imum)?|budget(?: of| de)?|moins de|pas plus de|اقل من|ميزانيه) (\d{3,7}|\d{1,3}k)(?= )/u, (m) => { out.budget = /k$/.test(m[1]) ? parseInt(m[1], 10) * 1000 : Number(m[1]); });
  const each = out.budget != null && eat(/ (?:per person|per head|each|a head|par personne|par tete|chacune?|kol wahed|للشخص|لكل واحد|لكل شخص)(?= )/u, () => { out.concepts -= 1; });
  if (eat(/ (?:for two|for the two of us|the two of us|a deux|pour deux|for 2|pour 2|nous deux|لزوج|لاثنين)(?= )/u, () => { out.people = 2; out.concepts -= 1; }) && out.budget != null && !each) out.total = out.budget;
  if (out.budget != null && !each && eat(/ (?:in total|total|altogether|en tout|for (?:all|everyone)|for the (?:whole )?group|pour (?:tous|tout le monde)|في المجموع)(?= )/u, () => { out.concepts -= 1; })) out.total = out.budget;
  eat(/ (?:for |pour |we are |on est |nous sommes |a )?(\d{1,2}|two|three|four|five|six|seven|eight|ten|deux|trois|quatre|cinq|sept|huit|dix) (?:people|persons?|friends|guests|of us|teenagers?|students|girls|guys|tourists|colleagues|personnes|amis|amies|copains|copines|filles|garcons|etudiants|touristes|collegues|ados|adults?|adultes?|s7ab|shab|اشخاص|افراد|ناس|صحاب|اصدقاء)(?= )/u, (m) => { out.people = Number(m[1]) || NUM[m[1]]; if (/friends|ami(?:e)?s|copains|copines|teen|student|girls|guys|filles|etudiants|ados|s7ab|shab|صحاب|اصدقاء/.test(m[0])) out.who = 'friends'; }) || eat(/ (?:group of|groupe de|صحاب|جماعه صحاب|جماعه) (\d{1,2}|two|three|four|five|six|seven|eight|ten|deux|trois|quatre|cinq|sept|huit|dix)(?= )/u, (m) => { out.people = Number(m[1]) || NUM[m[1]]; if (!out.who) out.who = 'friends'; });
  if (out.total != null && out.people > 1) out.budget = Math.floor(out.total / out.people);
  eat(/ (?:ساعتين|sa3tin|sa3tayn|deux petites heures|a couple of hours)(?= )/u, () => { out.hours = 2; }) || eat(/ (?:for|about|pendant|environ|لمده) (\d{1,2}|two|three|four|five|deux|trois|quatre|cinq) ?(?:hours?|hrs?|heures?|ساعات)(?= )/u, (m) => { out.hours = Number(m[1]) || NUM[m[1]]; }) || eat(/ (?:whole day|full day|all day|entire day|نهار كامل|nhar kamel|toute la journee|journee entiere|journee complete|اليوم كله|يوم كامل)(?= )/u, () => { out.hours = 12; }) || eat(/ (?:half a day|half day|demi journee|نصف يوم)(?= )/u, () => { out.hours = 5; });
  // The day and the hour.
  const plus = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  eat(/ (?:day after tomorrow|apres demain|بعد غد|غير غدوه)(?= )/u, () => { out.date = plus(2); }) || eat(/ (?:tomorrow|demain|غدا|غدوه|ghodwa)(?= )/u, () => { out.date = plus(1); }) || eat(/ (?:today|aujourd hui|lyoum|اليوم)(?= )/u, () => { out.date = plus(0); })
    || eat(/ (?:this |next |the |ce |le )?(?:week ?ends?|week ?end|نهايه الاسبوع|الويكاند)(?= )/u, () => { const wd = now.getDay(); out.date = wd === 5 || wd === 6 ? plus(0) : plus((5 - wd + 7) % 7); out.weekend = true; }); // Friday and Saturday
  if (!out.date) for (const [k, re] of DAYS) { const i = DAYS.findIndex((x) => x[0] === k); if (eat(re, () => { out.date = plus((i - now.getDay() + 7) % 7); out.day = k; })) break; }
  eat(/ (?:at |a |from |vers |around |about |des |الساعه )?(\d{1,2})(?:h(\d{2})?|h| ?(am|pm|o clock|heures?))(?= )/u, (m) => { let h = Number(m[1]); if (h > 24) return false; if (m[3] === 'pm' && h < 12) h += 12; out.start = `${String(h % 24).padStart(2, '0')}:${m[2] ?? '00'}`; return true; });
  for (const [k, re, at] of PT) if (eat(re, () => { out.part = k; if (!out.start) out.start = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`; if (/tonight|ce soir|cette nuit|this morning|ce matin|هذه الليله|الليله/.test(s) && !out.date) out.date = plus(0); })) break;
  // Where: one place, or either of two ("Hydra or El Biar").
  for (const p of PLACES) { if (out.altArea) break; eat(p.re, (_, no) => { if (no) out.notArea = p.key; else if (!out.area) out.area = p.key; else { out.altArea = p.key; out.concepts -= 1; } }); }
  for (const p of NEARBY) if (eat(p.re, (_, no) => { if (no) return false; if (out.area) { out.concepts -= 1; return true; } out.place = p.key; return true; })) break;
  if (!out.area) eat(/ (?:au centre|centre ville|(?:in the |the |le )?cent(?:re|er)(?! (?:commercia|cultur|d))|city (?:centre|center)|down ?town|alger centre|وسط المدينه|وسط البلاد|السنتر)(?= )/u, () => { out.area = 'centre'; });
  if (!out.area && !out.place) eat(ALSO, (m) => { out.place = m[0].trim(); });
  eat(/ (?:near me|nearby|close by|close to me|around me|around here|walking distance|not far|a cote(?: de moi)?|pres de moi|pres d ici|autour de moi|proche de moi|pas loin|dans le coin|قريب مني|حدايا|بجانبي|القريب|قريبه)(?= )/u, () => { out.near = true; });
  // How.
  eat(/ (?:open now|still open|right now|now|currently open|open|ouvert(?:e|s|es)?(?: maintenant)?|maintenant|encore ouvert|مفتوح(?:ه)?(?: الان| دوك)?|الان|دوك|ضرك)(?= )/u, () => { out.open = true; });
  eat(/ (?:free(?! (?:afternoon|evening|morning|day|time|today|tomorrow|tonight|weekend|on|this|until|for))|for free|gratuit(?:e|s|es)?|gratuitement|no money|مجاني(?:ه)?|باطل)(?= )/u, () => { out.free = true; });
  eat(/ (?:cheap(?:er)?|inexpensive|affordable|low budget|low cost|budget|pas cher|pas chere|pas chers|bon marche|abordable|petit budget|رخيص(?:ه)?|اقتصادي)(?= )/u, () => { out.cheap = true; });
  for (const [k, re] of TR) if (eat(re, () => { out.transport = k; if (k === 'transit') out.unknown.push('transit'); })) break;
  eat(IN, () => { out.setting = 'indoor'; }) || eat(OUT, (_, no) => { out.setting = no ? 'indoor' : 'outdoor'; }); while (eat(IN, () => { out.concepts -= 1; }));
  for (const [k, re] of NH) eat(re, () => { out.unknown.push(k); });
  for (const [k, re] of OC) if (eat(re, () => { out.occasion = k; })) break;

  // What, in the order it was said, so "dinner then a view" stays in that order.
  const found = []; const at = new Map();
  for (const w of compiled) for (let i = 0; i < 2; i += 1) if (!eat(w.re, (m, no, idx) => { (no ? out.avoid : found).push(w.key); if (!no) at.set(w.key, Math.min(at.get(w.key) ?? 1e9, idx)); })) break;
  for (const [k, re, cats] of D) if (eat(re, (_, no) => !no && void (out.dated = { kind: k, cats }))) break;
  for (const [k, re] of WH) if (eat(re, (_, no) => { if (no) return false; if (!out.who) out.who = k; return true; })) break;
  for (const [k, re] of MO) eat(re, (_, no) => { if (no) return false; out.moods.push(k); return true; }); if (out.moods.includes('romantic') && (!out.who || (out.who === 'friends' && out.people == null))) out.who = 'date'; if (out.area || out.place) out.near = false; if (out.unknown.includes('quiet')) out.moods.push('quiet');
  if (out.area === 'casbah' && !out.wants.includes('monument') && !found.includes('monument') && / (?:visit(?:er|e)?|see|explore|voir|decouvrir|nktachef|nzour(?:o|ou)?|نزور|نشوف)(?= )/.test(fold(text))) { found.unshift('monument'); at.set('monument', 0); } // the Casbah is itself the sight
  out.wants = [...new Set(found)].filter((w) => !out.avoid.includes(w)).sort((a, b) => at.get(a) - at.get(b));
  // "Algerian restaurant" is one wish, not two: the general word goes when a precise one from the
  // same part of the day says more. The same for "a walk in a park", "fun for the kids".
  const between = (a, b) => ` ${s.slice(Math.min(at.get(a), at.get(b)), Math.max(at.get(a), at.get(b)))} `;
  const g = (k, by) => { if (out.wants.includes(k) && out.wants.some((w) => by.includes(w) && Math.abs(at.get(w) - at.get(k)) < 40 && !JOIN.test(between(w, k)) && !(BIG.includes(k) && AND.test(between(w, k))))) out.wants = out.wants.filter((x) => x !== k); };
  const DISH = ['pizza', 'burger', 'sushi', 'fish', 'grill', 'traditional', 'italian']; g('food', [...DISH, 'lunch', 'dinner', 'breakfast', 'hotel']); g('coffee', ['breakfast', 'sweet']); if (/ (?:book ?cafe|cafe litteraire|cafe librairie) /.test(s)) g('coffee', ['library']); g('fun', Object.keys(WANTS).filter((k) => !['fun', 'food', 'lunch', 'dinner', 'coffee'].includes(k)));
  g('culture', ['museum', 'gallery', 'monument', 'library']); g('walk', ['park', 'beach', 'hike', 'market']); g('hike', ['park', 'zoo']); g('adventure', ['hike', 'bowling', 'games']); g('fun', ['adventure']); g('italian', ['pizza']); g('view', ['rooftop']); g('spa', ['hammam']); g('mall', ['cinema']); g('shopping', ['mall', 'market', 'library']); g('night', ['bar', 'live']); g('monument', ['museum', 'gallery', 'park', 'beach', 'zoo', 'market', 'library']); g('sport', ['pool']);
  out.rest = s.replace(/\u0001/g, ' ').trim().split(/\s+/).filter((w) => w && !FILL.has(w) && !FILL.has(w.replace(/^(?:و|ب|ف|ل)?ال/, '')) && w.length > 1);
  // Two different things to do, said together, are a small programme rather than one place.
  const meal = out.wants.find((w) => ['lunch', 'dinner', 'breakfast', 'food', 'coffee'].includes(w)); const dish = out.wants.filter((w) => DISH.includes(w) || ['rooftop', 'view', 'live', 'sweet'].includes(w));
  const together = !JOIN.test(fold(text)) && meal && dish.length && out.wants.every((w) => w === meal || dish.includes(w)); // "sushi for dinner", "dinner with a view"
  const steps = together ? [[meal, ...dish]] : out.wants.map((w) => [w]); out.steps = steps.length > 1 && !steps.some((x) => WANTS[x[0]].slot === 'sleep') ? steps : []; if (together) out.one = [meal, ...dish];
  if (!out.part && !out.start) { const p = WANTS[out.wants[0]]?.part; if (p) out.meal = p; }
  return out;
}

// Is the sentence a wish (true), or most likely the name of a place (false)? "Zephyr Lounge" has
// one familiar word and one that isn't; "lounge" alone, or "quiet lounge in Hydra", is a wish. Nobody
// names a place with a whole sentence, so a long one is a wish as soon as part of it is understood.
export function isWish(u) { return u.concepts > 0 && (u.rest.length === 0 || (u.concepts >= 2 && u.rest.length <= 1) || (u.concepts >= 3 && u.rest.length <= 3) || (u.words >= 7 && u.concepts >= 2) || u.words >= 9); }
