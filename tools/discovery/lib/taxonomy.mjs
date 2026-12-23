// Purday taxonomy. A PLACE is one physical establishment with one place_type. What people can do
// or get there are OFFERINGS (many per place): activity, experience, service, facility, food,
// stay, package, event. A hotel is one place with offerings stay + swimming_pool + restaurant +
// spa; it is never several places.
const fold = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// place_type -> [purday kind, Google-category pattern, name pattern]. First match on the primary
// Google category wins; the name pattern is used to check (and, if strong, to challenge) it.
export const PLACE_TYPES = [
  ['hotel', 'stay', /\bhotel\b|hotellerie|complexe hotelier|resort|فندق/, /\bhotel\b|\bfondouk\b|فندق|resort/],
  ['apart_hotel', 'stay', /residence hoteliere|appart.?hotel|residence de tourisme|appartements? de vacances|location (de )?vacances|maison de vacances|chalet/, /residence|appart/],
  ['guest_house', 'stay', /maison d.hotes|chambre d.hotes|auberge|bed and breakfast|hebergement/, /maison d.hotes|auberge|dar\b/],
  ['hostel', 'stay', /auberge de jeunesse|hostel|هوستيل/, /hostel|auberge de jeunesse/],
  ['camping', 'stay', /camping|bungalow|glamping/, /camping|bungalow/],
  ['travel_agency', 'agency', /agence de voyages?|voyagiste|tour.?operat|agence de tourisme|agence de visites touristiques|travel agency|مكتب سفريات|وكالة سياحية|وكالة سفر/, /voyage|travel|tour|tourisme|سياحة|أسفار|اسفار|للسياحة/],
  ['hajj_omra_agency', 'agency', /hajj|omra|pelerinage/, /omra|hajj|عمرة|حج/],
  ['car_rental', 'agency', /location de voitures?|loueur de voitures|car rental|location de vehicules/, /location|rent ?a ?car|cars?\b/],
  ['visa_service', 'services', /visa|conseiller visa|services d.immigration/, /visa/],
  ['airline_office', 'agency', /compagnie aerienne|airline/, /airlines?|air\b/],
  ['seafood_restaurant', 'food', /restaurant de (poissons?|fruits de mer)|poissonnerie|fruits de mer/, /poisson|fruits de mer|seafood|sardine/],
  ['pizzeria', 'food', /pizzeria|pizzas? a emporter|pizza/, /pizz/],
  ['fast_food', 'food', /restauration rapide|poulet frit|متجر الدجاج|fast.?food|sandwicherie|snack|burger|kebab|chawarma|shawarma|tacos|hamburger|friterie/, /fast|snack|burger|tacos|chawarma|shawarma|kebab|sandwich/],
  ['grill_restaurant', 'food', /grill|rotisserie|steakhouse|barbecue|mechoui/, /grill|braise|mechoui|شواء/],
  ['restaurant', 'food', /restaurant|brasserie|bistro|cuisine|traiteur|cantine|couscous|creperie|aire de restauration|ساحة المأكولات|مطعم/, /restaurant|resto\b|مطعم|brasserie/],
  ['pastry_shop', 'food', /patisserie|confiserie|chocolat|gateau|cake/, /patisserie|gateau|حلويات|sweets|cake/],
  ['bakery', 'food', /boulangerie|viennoiserie/, /boulangerie|مخبزة/],
  ['ice_cream', 'food', /glacier|glace|creme glacee|بوظة|frozen yogurt/, /glac|gelato|بوظة/],
  ['juice_bar', 'food', /bar a jus|jus de fruits|smoothie|متجر عصائر/, /jus|juice|smoothie/],
  ['tea_room', 'food', /salon de the|maison de the/, /salon de the|tea/],
  ['cafe', 'food', /cafe|coffee|cafeteria|مقهى|كافيه|كافتيريا|espresso/, /cafe|coffee|caffe|مقهى|كافيه/],
  ['museum', 'culture', /musee|museum|متحف/, /musee|museum|متحف/],
  ['historic_site', 'culture', /monument|site historique|lieu historique|patrimoine|ruines|fort\b|palais|casbah|citadelle|mausolee|vestiges/, /palais|fort|bastion|casbah|mausolee|monument|قصر|حصن/],
  ['art_gallery', 'culture', /galerie d.art|galerie\b|art gallery/, /galerie|gallery/],
  ['theatre', 'culture', /theatre|opera|salle de spectacle|salle de concert/, /theatre|opera|مسرح/],
  ['cinema', 'culture', /cinema|salle de cinema|multiplex/, /cinema|سينما/],
  ['cultural_centre', 'culture', /centre culturel|maison de la culture|centre des arts|palais de la culture/, /culturel|culture|ثقاف/],
  ['library', 'culture', /bibliotheque|mediatheque/, /bibliotheque|مكتبة/],
  ['place_of_worship', 'culture', /mosquee|eglise|basilique|cathedrale|synagogue|zaouia|lieu de culte|مسجد|جامع/, /mosquee|eglise|basilique|مسجد|جامع|زاوية/],
  ['tourist_attraction', 'culture', /attraction touristique|point d.interet|site touristique|lieu touristique/, null],
  ['tourist_information', 'services', /office de tourisme|office du tourisme|information touristique/, /office.*tourisme/],
  ['beach', 'outdoor', /plage|beach|club de plage|شاطئ|الشاطئي/, /plage|beach|شاطئ/],
  ['park', 'outdoor', /parc\b|parc urbain|jardin public|square|jardin botanique|jardin\b|حديقة/, /parc|jardin|حديقة|square/],
  ['hiking_trail', 'outdoor', /circuit de randonnee|sentier de randonnee|randonnee/, /randonnee|sentier/],
  ['forest', 'outdoor', /foret|bois\b|reserve naturelle|parc national|غابة/, /foret|غابة|bois/],
  ['viewpoint', 'outdoor', /belvedere|point de vue|panorama|observatoire/, /belvedere|panorama|vue/],
  ['marina', 'outdoor', /port de plaisance|marina|club nautique|base nautique/, /marina|port|nautique/],
  ['lake_dam', 'outdoor', /lac\b|barrage|cascade|source thermale/, /lac|barrage|cascade/],
  ['zoo', 'entertainment', /zoo|parc animalier|jardin zoologique|aquarium/, /zoo|aquarium/],
  ['amusement_park', 'entertainment', /parc d.attractions|parc de loisirs|centre de loisirs|parc aquatique|aquapark|fete foraine|manege/, /parc d.attraction|loisir|aqua|land\b|world\b/],
  ['bowling', 'entertainment', /bowling/, /bowling/],
  ['escape_game', 'entertainment', /escape game|jeu d.evasion|escape room/, /escape/],
  ['karting', 'entertainment', /karting/, /kart/],
  ['laser_paintball', 'entertainment', /paintball|laser game|laser tag|airsoft/, /paintball|laser/],
  ['game_room', 'entertainment', /salle de jeux|arcade|jeux video|cybercafe|playstation|realite virtuelle|billard/, /games?|jeux|gaming|ps[45]|billard|vr\b/],
  ['kids_play', 'entertainment', /aire de jeux|terrain de jeux?\b|espace de jeux pour enfants|parc pour enfants|centre de loisirs pour enfants|jeux pour enfants|garderie de jeux/, /kids|kid'?s|enfants|اطفال|أطفال/],
  ['events_venue', 'events', /salle des fetes|salle de banquet|salle de reception|lieu de mariage|salle de mariage|organisation de fetes|wedding venue/, /salle des fetes|salle de fete|reception|mariage|قاعة|حفلات/],
  ['lounge_bar', 'nightlife', /lounge|bar\b|pub\b|bar a chicha|chicha|narguile|cabaret|discotheque|boite de nuit|night ?club/, /lounge|bar\b|pub\b|chicha|club/],
  ['spa_hammam', 'sport_wellness', /hammam|spa\b|centre de bien.etre|massage|thalasso|sauna|حمام/, /hammam|spa\b|حمام|massage|wellness/],
  ['gym', 'sport_wellness', /salle de sport|fitness|gym|musculation|crossfit|club de remise en forme|centre de fitness/, /gym|fitness|sport|muscu|crossfit/],
  ['swimming_pool', 'sport_wellness', /piscine|centre aquatique|natation/, /piscine|aqua|مسبح/],
  ['sports_complex', 'sport_wellness', /complexe sportif|stade|terrain de (football|sport)|city stade|salle omnisport|club sportif|club de sport|centre de sport|centre sportif|club de (football|tennis|padel)|padel|tennis/, /stade|complexe|padel|tennis|foot|ملعب/],
  ['equestrian', 'sport_wellness', /equitation|centre equestre|club hippique|ecurie/, /equestre|hippique|cheval|فروسية/],
  ['diving_watersports', 'sport_wellness', /plongee|centre de plongee|jet.?ski|sports nautiques|kitesurf|surf\b/, /plongee|diving|jet|surf|kite/],
  ['martial_arts_dance', 'sport_wellness', /arts martiaux|karate|judo|taekwondo|boxe|ecole de danse|yoga|pilates/, /karate|judo|boxe|danse|yoga|pilates/],
  ['shopping_mall', 'shopping', /centre commercial|galerie marchande|mall/, /mall|centre commercial|city center/],
  ['market', 'shopping', /marche\b|souk|marche couvert|bazar/, /marche|souk|سوق/],
  ['supermarket', 'shopping', /supermarche|hypermarche|superette|epicerie|alimentation generale|magasin d.alimentation/, /superette|market|alimentation/],
  ['crafts_souvenirs', 'shopping', /artisanat|souvenir|antiquaire|poterie|tapis|bijouterie traditionnelle/, /artisan|souvenir|tapis|dinanderie/],
  ['bookshop', 'shopping', /librairie/, /librairie|مكتبة/],
  ['shop', 'shopping', /boutique|magasin|centre de marques|boucherie|papeterie|fleuriste|vetements|chaussures|bijouterie|parfumerie|cosmetique|telephonie|electromenager|meubles|opticien/, /boutique|store|shop/],
  ['pharmacy_health', 'services', /pharmacie|hopital|clinique|medecin|dentiste|dispensaire|urologue|cardiologue|pediatre|gynecologue|ophtalmologue|laboratoire|cabinet medical|centre medical|polyclinique/, /pharmacie|clinique|cabinet|صيدلية/],
  ['bank_post', 'services', /banque|distributeur|bureau de change|poste\b|assurance/, /banque|bank|poste|assurance/],
  ['fuel_auto', 'services', /station.service|garage|mecanique|parking|atelier de reparation|lavage auto|pneus|pieces auto|concessionnaire/, /naftal|station|garage|auto/],
  ['beauty', 'services', /salon de coiffure|coiffeur|institut de beaute|barbier|esthetique|onglerie/, /coiffure|beaute|barber|beauty/],
  ['education', 'education', /ecole|universite|lycee|institut|faculte|college|creche|formation|cours de/, /ecole|universite|institut|school/],
  ['transport', 'transport', /compagnie (ferroviaire|de transport)|\bgare\b|station de metro|metro leger|telepherique|aeroport|\btaxi|\bbus\b|tramway|\barret\b|\bport\b|gare routiere|service de transport/, /gare|station|aeroport|airport/],
  ['office', 'other', /siege social|bureau\b|entreprise|societe|administration|construction|fabricant|entrepot|grossiste|association|organisation|service de livraison|expedition|lotissement|immeuble|edifice a appartements|copropriete|mbn|مبنى سكني|soupe populaire|mairie|apc\b|ambassade|consulat|agence de (publicite|communication|marketing)|immobili|cabinet (d.avocat|comptable)|notaire/, /sarl|eurl|spa\b|group|holding|immobili|consulting/],
];
const COMPILED = PLACE_TYPES.map(([type, kind, cat, name]) => ({ type, kind, cat, name }));

export function typeFromCategory(category) {
  const c = fold(category); if (!c) return null;
  for (const t of COMPILED) if (t.cat.test(c)) return t;
  return null;
}
export function typeFromName(name) {
  const n = fold(name); if (!n) return null;
  // Only strong, unambiguous name words: "Hotel X", "Restaurant X", "Agence de voyages X".
  const STRONG = [['hotel', /^(grand )?hotel\b|\bhotel$|فندق/], ['restaurant', /^restaurant\b|\brestaurant$|^مطعم/], ['pizzeria', /^pizzeria\b|\bpizzeria$/],
    ['cafe', /^(cafe|coffee|salon de the)\b|^مقهى|^كافيه/], ['travel_agency', /agence de voyages?|voyages?$|\btravel\b|tours?$|سياحة|اسفار|أسفار/],
    ['pharmacy_health', /^pharmacie\b|^صيدلية/], ['museum', /^musee\b|^متحف/], ['beach', /^plage\b|^شاطئ/], ['patisserie', /^patisserie\b/],
    ['events_venue', /^salle des fetes|^salle de fetes|^salle de reception|^قاعة (الحفلات|حفلات)/], ['gym', /\b(gym|fitness)\b/], ['car_rental', /location (de )?voitures?|rent ?a ?car/],
    ['supermarket', /^superette|^supermarche/], ['school', /^ecole\b|^lycee\b/], ['real_estate', /immobili/], ['mosque', /^mosquee|^مسجد|^جامع/]];
  for (const [t, re] of STRONG) if (re.test(n)) return t;
  return null;
}
export const kindOfType = (type) => COMPILED.find((t) => t.type === type)?.kind ?? null;

// Offerings vocabulary: key -> [type, label, pattern]. Patterns run on folded text (no accents).
export const OFFERINGS = {
  // activities
  swimming: ['activity', 'Swimming', /piscine|swimming pool|natation|baignade|مسبح/],
  beach_day: ['activity', 'Beach', /plage privee|acces (a la )?plage|plage\b|beach|شاطئ/],
  hiking: ['activity', 'Hiking and walks', /randonnee|hiking|trekking|sentier|balade en foret/],
  diving: ['activity', 'Diving and snorkelling', /plongee|snorkel|diving/],
  watersports: ['activity', 'Water sports', /jet.?ski|kayak|paddle|kitesurf|planche a voile|ski nautique|parachute ascensionnel|flyboard/],
  boat_trip: ['activity', 'Boat trips', /balade en (mer|bateau)|sortie en mer|excursion en bateau|croisiere|boat trip/],
  fishing: ['activity', 'Fishing', /peche\b|fishing/],
  horse_riding: ['activity', 'Horse riding', /equitation|balade a cheval|centre equestre|horse riding|poney/],
  bowling: ['activity', 'Bowling', /bowling/],
  karting: ['activity', 'Karting', /karting/],
  paintball_laser: ['activity', 'Paintball or laser game', /paintball|laser game|laser tag|airsoft/],
  escape_game: ['activity', 'Escape game', /escape game|escape room|jeu d.evasion/],
  arcade_vr: ['activity', 'Arcade, video games or VR', /salle de jeux|arcade|jeux video|playstation|ps5|realite virtuelle|\bvr\b|simulateur/],
  billiards: ['activity', 'Billiards', /billard|snooker|pool table/],
  kids_play: ['activity', 'Children\'s play', /aire de jeux|espace (de jeux|enfants|kids)|jeux pour enfants|kids club|club enfants|trampoline|parc de jeux|playground|اطفال|أطفال/],
  amusement_rides: ['activity', 'Amusement rides', /manege|attractions? pour (enfants|toute la famille)|grande roue|montagnes russes|auto.?tamponneuses/],
  water_park: ['activity', 'Water park', /parc aquatique|aquapark|toboggans?/],
  fitness: ['activity', 'Fitness and gym', /salle de sport|fitness|musculation|cardio|crossfit|\bgym\b/],
  yoga_dance: ['activity', 'Yoga, pilates or dance', /yoga|pilates|zumba|cours de danse|aerobic/],
  martial_arts: ['activity', 'Martial arts and boxing', /karate|judo|taekwondo|boxe|kick.?boxing|mma\b|arts martiaux/],
  football: ['activity', 'Football', /terrain de (foot|football)|city stade|five.?a.?side|futsal|foot a 5|\bfoot\b/],
  tennis_padel: ['activity', 'Tennis or padel', /tennis|padel/],
  climbing: ['activity', 'Climbing', /escalade|accrobranche|via ferrata|climbing/],
  cycling: ['activity', 'Cycling', /location de velos|velo\b|cyclisme|vtt\b/],
  quad: ['activity', 'Quad and buggy', /quad|buggy/],
  camping: ['activity', 'Camping', /camping|bivouac|glamping/],
  picnic: ['activity', 'Picnic', /pique.?nique|picnic/],
  cinema: ['activity', 'Film screenings', /seances?|projection|film|cinema|سينما/],
  shows: ['activity', 'Shows and concerts', /spectacle|concert|soiree musicale|musique live|live music|piece de theatre|one man show|stand.?up/],
  museum_visit: ['activity', 'Museum and exhibitions', /exposition|collection permanente|visite du musee|exhibition|متحف/],
  shopping: ['activity', 'Shopping', /boutiques|centre commercial|shopping/],
  karaoke: ['activity', 'Karaoke', /karaoke/],
  cooking_class: ['experience', 'Cooking class', /cours de cuisine|atelier (de )?cuisine|cooking class/],
  // experiences
  guided_tour: ['experience', 'Guided tour', /visite guidee|guided tour|guide touristique|circuit decouverte|excursion guidee/],
  heritage_visit: ['experience', 'Heritage visit', /patrimoine|historique|casbah|ottoman|romain|vestiges|ruines|monument/],
  sea_view: ['experience', 'Sea view', /vue (sur la )?mer|vue panoramique sur la (mer|baie)|sea view|front de mer|pieds dans l.eau/],
  panoramic_view: ['experience', 'Panoramic view', /vue panoramique|panorama|rooftop|terrasse panoramique|belvedere/],
  traditional_hammam: ['experience', 'Traditional hammam', /hammam traditionnel|hammam\b|gommage|حمام/],
  desert_trip: ['experience', 'Sahara trip', /sahara|desert|djanet|tamanrasset|timimoun|taghit|ghardaia|بشار|الصحراء/],
  live_entertainment: ['experience', 'Live entertainment', /animation|dj\b|soiree a theme|soirees?\b|orchestre|chaabi|andalou/],
  // services
  delivery: ['service', 'Delivery', /livraison|delivery|yassir|توصيل/],
  takeaway: ['service', 'Takeaway', /a emporter|take.?away|vente a emporter/],
  reservations: ['service', 'Reservations', /reservation|reserver|book now|booking/],
  event_hosting: ['service', 'Weddings and events', /mariages?|fetes?|banquets?|reception|seminaires?|evenements? (prives|d.entreprise)|anniversaires?|حفلات|أعراس|اعراس/],
  catering: ['service', 'Catering', /traiteur|catering/],
  room_service: ['service', 'Room service', /room service|service en chambre|service d.etage/],
  airport_shuttle: ['service', 'Airport shuttle', /navette (aeroport|gratuite)|transfert aeroport|airport shuttle|airport transfer/],
  visa_assistance: ['service', 'Visa assistance', /\bvisas?\b|تأشيرة|فيزا/],
  air_tickets: ['service', 'Air tickets', /billetterie|billets? d.avion|air tickets|vols? (internationaux|nationaux)|reservation de vols|تذاكر/],
  hotel_booking: ['service', 'Hotel booking', /reservation d.hotels?|hotel booking|reservation hotel/],
  car_rental: ['service', 'Car rental', /location de voitures?|location de vehicules|rent a car|car rental/],
  omra_hajj: ['package', 'Omra / Hajj', /omra|umrah|hajj|عمرة|حج/],
  wifi: ['service', 'Wi-Fi', /wi.?fi|wifi/],
  parking: ['facility', 'Parking', /parking|stationnement|موقف/],
  wheelchair_access: ['service', 'Wheelchair access', /fauteuil roulant|wheelchair|pmr\b|accessible aux personnes/],
  card_payment: ['service', 'Card payment', /cartes? de credit|cartes? de debit|paiement par carte|cib|edahabia|tpe\b/],
  breakfast: ['service', 'Breakfast', /petit.?dejeuner|breakfast|brunch|فطور/],
  conference: ['facility', 'Meeting rooms', /salle de (conference|reunion|seminaire)|meeting room|centre d.affaires|business center/],
  // facilities
  swimming_pool: ['facility', 'Swimming pool', /piscine|swimming pool|مسبح/],
  spa: ['facility', 'Spa', /\bspa\b|centre de bien.etre|wellness|massage|soins du corps|sauna|jacuzzi/],
  gym_facility: ['facility', 'Gym', /salle de (sport|fitness)|fitness center|centre de fitness|\bgym\b/],
  restaurant_on_site: ['facility', 'Restaurant', /\brestaurants?\b|مطعم/],
  terrace: ['facility', 'Terrace', /terrasse|terrace|rooftop/],
  garden: ['facility', 'Garden', /jardin|garden|espace vert/],
  private_beach: ['facility', 'Private beach', /plage privee|private beach/],
  prayer_room: ['facility', 'Prayer room', /salle de priere|musalla|مصلى|zone de priere/],
  // food
  traditional_cuisine: ['food', 'Algerian traditional', /cuisine traditionnelle|couscous|chorba|chakhchoukha|rechta|berkoukes|tlitli|dolma|mhadjeb|garantita|karantika|بوراك|كسكس|شوربة/],
  seafood: ['food', 'Seafood', /poissons?|fruits de mer|crevettes|calamars|sardines?|dorade|loup de mer|seafood/],
  grill: ['food', 'Grill', /grillades?|brochettes?|mechoui|merguez|grill|charbon|barbecue|شواء/],
  pizza: ['food', 'Pizza', /pizzas?/],
  burgers_sandwiches: ['food', 'Burgers and sandwiches', /burgers?|sandwich|tacos|panini|chawarma|shawarma|kebab|hot.?dog/],
  pastries: ['food', 'Pastries and desserts', /patisseries?|gateaux|desserts?|baklawa|makrout|croissants?|viennoiseries|cakes?|حلويات/],
  ice_cream: ['food', 'Ice cream', /glaces?\b|ice cream|gelato|sorbet/],
  coffee: ['food', 'Coffee', /\bcafe\b|espresso|cappuccino|latte|coffee|قهوة/],
  tea: ['food', 'Tea', /\bthe\b (a la menthe|vert)|salon de the|\btea\b|شاي/],
  juices: ['food', 'Juices and smoothies', /jus (de fruits|frais|naturels?)|smoothies?|cocktails? de fruits|milkshakes?/],
  asian: ['food', 'Asian', /sushis?|asiatique|chinois|japonais|thai|ramen|wok/],
  italian: ['food', 'Italian', /italien(ne)?|pasta|pates fraiches|lasagnes?|risotto/],
  turkish: ['food', 'Turkish', /turc|turque|turkish|iskender|lahmacun|pide/],
  levantine: ['food', 'Syrian / Lebanese', /syrien(ne)?|libanais(e)?|houmous|falafel|chawarma syrien/],
  french: ['food', 'French', /cuisine francaise|bistrot|french cuisine/],
  // stay
  rooms: ['stay', 'Rooms', /chambres?|rooms?|suites?|غرف/],
  apartments: ['stay', 'Apartments', /appartements?|studios?|f[1-5]\b|apartments?/],
  // packages (travel agencies)
  international_tours: ['package', 'International trips', /voyages? organises|circuits? (a l.)?international|sejours? a l.etranger|istanbul|turquie|tunisie|dubai|egypte|malaisie|europe|international/],
  domestic_tours: ['package', 'Domestic trips', /tourisme (interne|national)|voyages? nationaux|circuits? nationaux|sud algerien|decouverte de l.algerie|national\b/],
  cruises: ['package', 'Cruises', /croisieres?|cruise/],
  honeymoon: ['package', 'Honeymoon', /voyage de noces|lune de miel|honeymoon/],
};

// Google "about" options -> offering key.
export const ABOUT_MAP = [
  [/fauteuil roulant/, 'wheelchair_access'], [/wi-?fi/i, 'wifi'], [/livraison/, 'delivery'], [/vente a emporter|a emporter/, 'takeaway'],
  [/parking/, 'parking'], [/cartes? de (credit|debit)|paiements? mobiles/, 'card_payment'], [/zone de priere/, 'prayer_room'], [/reservation/, 'reservations'],
  [/petit-dejeuner|petit dejeuner/, 'breakfast'], [/terrasse/, 'terrace'], [/salle d.allaitement|table a langer/, 'kids_facilities'],
];

// Which offerings are plausible for which kind, for website text (keeps a café footer mentioning
// "piscine municipale" from giving the café a pool). Images and Google categories are not filtered.
export const PLAUSIBLE = {
  // Hotels have almost anything on site, but trips and heritage on their pages describe the area or
  // a partner agency, not what the hotel sells (found in the 2026-12-23 review of multi-offering hotels).
  stay: ['food', 'facility', 'service', 'activity', 'stay', 'event', 'experience:sea_view', 'experience:panoramic_view', 'experience:live_entertainment', 'experience:traditional_hammam', 'experience:guided_tour'],
  food: ['food', 'service', 'facility:terrace', 'facility:garden', 'facility:parking', 'experience:sea_view', 'experience:panoramic_view', 'experience:live_entertainment', 'activity:kids_play', 'activity:shows', 'facility:prayer_room'],
  agency: ['package', 'service', 'experience:guided_tour', 'experience:desert_trip', 'activity:boat_trip', 'activity:hiking', 'activity:camping'],
  culture: ['activity', 'experience', 'service', 'facility:garden', 'facility:parking', 'facility:terrace'],
  outdoor: ['activity', 'experience', 'service', 'facility', 'food'],
  entertainment: ['activity', 'experience', 'service', 'facility', 'food'],
  sport_wellness: ['activity', 'service', 'facility', 'experience:traditional_hammam'],
  nightlife: ['activity', 'experience', 'service', 'food', 'facility'],
  events: ['service', 'facility', 'food', 'experience'],
  shopping: ['activity:shopping', 'service', 'facility:parking', 'food', 'activity:kids_play', 'activity:cinema', 'activity:bowling', 'activity:arcade_vr'],
};
export function plausible(kind, type, key) {
  const p = PLAUSIBLE[kind]; if (p === undefined) return ['service', 'facility'].includes(type);
  if (p === null) return true;
  return p.includes(type) || p.includes(`${type}:${key}`);
}

export function offeringsInText(text) {
  const t = fold(text); const out = [];
  for (const [key, [type, label, re]] of Object.entries(OFFERINGS)) { const m = t.match(re); if (m) out.push({ key, type, label, hit: t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, ' ') }); }
  return out;
}
export { fold };
