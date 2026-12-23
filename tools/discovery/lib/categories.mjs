// Coarse groups so a café is never merged with a sports complex on name alone, and so
// reports can show discoveries in Purday's categories. Google categories arrive in French.
const RULES = [
  ['stay', /h[oô]tel|auberge|r[ée]sidence|maison d.h[oô]tes|appartement|logement|motel|hostel|guest|camping|bungalow|h[ée]bergement|فندق/i],
  ['agency', /agence de voyages?|voyagiste|tour[- ]?op[ée]rateur|tourisme|visites? touristiques?|travel|omra|hajj|location de voitures?|car rental|وكالة/i],
  ['food', /restaurant|caf[ée]|salon de th[ée]|pizzeria|fast[- ]?food|snack|p[âa]tisserie|boulangerie|glacier|grill|cr[êe]perie|sandwich|burger|kebab|chawarma|traiteur|coffee|tea|food|restauration|pizzas?|[àa] emporter|cr[èe]me glac[ée]e|مطعم|مقهى|كافيه|بوظة|restaurant/i],
  ['culture', /mus[ée]e|monument|galerie|th[ée][âa]tre|cin[ée]ma|centre culturel|biblioth[èe]que|mosqu[ée]e|[ée]glise|basilique|site historique|patrimoine|attraction|lieu historique|op[ée]ra|museum/i],
  ['outdoor', /plage|parc|jardin|for[êe]t|r[ée]serve|belv[ée]d[èe]re|point de vue|port de plaisance|randonn|lac|barrage|nature|aire de pique|beach|park/i],
  ['entertainment', /attractions|escape|bowling|salle de jeux|karting|laser|paintball|aquarium|zoo|aquatique|loisirs|divertissement|jeux|arcade/i],
  ['sport_wellness', /salle de sport|fitness|gym|hammam|spa|massage|piscine|[ée]questre|plong[ée]e|stade|complexe sportif|sports? complex|club de sport|tennis|football|yoga/i],
  ['shopping', /centre commercial|march[ée]|boutique|magasin|artisanat|souvenir|supermarch[ée]|sup[ée]rette|[ée]picerie|librairie|mall|shopping|bazar/i],
  ['nightlife', /lounge|bar\b|discoth[èe]que|night|salle des f[êe]tes/i],
  ['transport', /gare|station de m[ée]tro|t[ée]l[ée]ph[ée]rique|a[ée]roport|taxi|bus|tramway|port\b/i],
  ['education', /[ée]cole|universit[ée]|lyc[ée]e|institut|facult[ée]|coll[èe]ge|school|university|cr[èe]che/i],
  ['services', /pharmacie|h[ôo]pital|clinique|m[ée]decin|banque|distributeur|bureau de change|poste|station[- ]service|police|ambassade|mairie|administration/i],
];
const PURDAY = { restaurant: 'food', cafe: 'food', hotel: 'stay', culture: 'culture', outdoor: 'outdoor', entertainment: 'entertainment', wellness: 'sport_wellness', sports: 'sport_wellness', shopping: 'shopping', nightlife: 'nightlife' };

export function groupOf(category, { purday = false } = {}) {
  if (!category) return null;
  if (purday) return PURDAY[String(category).toLowerCase()] ?? null;
  for (const [g, re] of RULES) if (re.test(category)) return g;
  return 'other';
}

export const GROUPS = RULES.map(([g]) => g).concat('other');
