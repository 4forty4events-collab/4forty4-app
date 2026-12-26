// Which listings belong in Purday, and where. One rule, applied to every listing the same way,
// each decision with a reason a person can check. Pure: no I/O.
//
// A place is in when someone could decide to go there for its own sake, turn up, and be let in.
//   keep          fits, in the right category
//   recategorise  fits, wrong category (`to`)
//   verify        may fit; the evidence disagrees or is missing. Stays visible, queued for a person
//   hide          does not fit. The record, its history and anything saved from it stay (is_stub)
//
// Evidence: our own name/category/contacts, plus how the source map classified it. The source
// class never decides alone when the name says otherwise: that is a disagreement -> verify.
export const fold = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[ً-ْٰ]/g, '').replace(/[أإآ]/g, 'ا').toLowerCase().replace(/\s+/g, ' ').trim();

// What a name says a place is.
const NAME = {
  hotel: /\bhotels?\b|فندق|\bresidence hoteliere|appart.?hotel|\bmarriott|sofitel|radisson|holiday inn|\bibis\b|golden tulip|auberge|maison d.hotes|\bhostel\b/,
  restaurant: /restaura|\bresto\b|pizz|burger|tacos|grill|مطعم|snack|\bfood\b|sushi|chicken|brasserie/,
  cafe: /\bcafe|coffee|cafet|\bthe\b|patisser|boulanger|glac|gelato|مقهى|كافيه|crep|macaron|donut/,
  wellness: /\bspa\b|hammam|حمام|massage|gym\b|fitness|salle de sport|musculation|bodybuilding|pilates|\byoga\b|قاعة الرياضة/,
  outdoor: /\bplage|beach|شاطئ|\bparc\b|\bpark\b|jardin|garden|حديقة|foret|\bbois\b|sablette|صابلات|belvedere|placette/,
  culture: /musee|museum|متحف|palais|theatre|مسرح|galerie|gallery|mosquee|mosque|cathedral|basili|monument|memorial|bastion|\bfort\b|casbah/,
  entertainment: /cinema|سينما|escape|karting|laser|bowling|aquapark|paintball|arcade/,
  sports: /stade|stadium|ملعب|piscine|\bpool\b|tennis|padel|plongee|diving|equestr|omnisport/,
  travel: /voyage|\btravel|\btours?\b|اسفار|سياحة/,
};
const nameSays = (n) => Object.keys(NAME).filter((k) => NAME[k].test(n));
const AGENCY = /agence de voyages?|voyagiste|agence de visites|سفريات|وكالة سياحية|وكالة سفر/;

// Source classes that are never somewhere to go out.
const NOT_A_PLACE = [
  [/gare routiere|station de metro|arret de|metro leger|service de transport|places de stationnement|parking/, 'a transport stop or car park'],
  [/siege social|administration gouv|cour federale|rabita|programme de logements|immeuble en copro/, 'an office or housing, not open to visitors'],
  [/fournisseur|equipement pour|materiel pour (la fab|boul|pisci)|machines a cafe|ماكينات|societe de construction|fontaine a eau|grossiste/, 'a supplier to businesses'],
  [/operateur (de reseau|telephon)|centre d.appel|concepteur de sites|hebergement de site|delivery|designer d.interieur|menuisier|reparation de tele|fournisseur de gps/, 'a business service'],
  [/centre de diagnostic|chirurgien|sante mentale|polycliniq/, 'a medical service'],
];
const RENTAL = /apartment|appartment|\bappart\b|\b[ft][2-5]\b|studio with|\bflat\b|villa (floor|beach)|close to the (metro|beach)|villa,? .*beach|min(utes)? from/;
// Clubs and messes for serving members: a visitor is not let in. An army museum, a square or a restaurant with "army" in its name is not one.
const FORCES = /\b(army|military|armed forces|officers?) (club|mess)\b|\b(cercle|mess|club) (national |central )?(de l.|des |de |d.)?(armee|militaires?|officiers?|garnison)|رابطه القوات المسلحه|رابطة القوات المسلحة|نادي (الجيش|الضباط)|النادي (الوطني للجيش|العسكري)/;
const GENERIC_OUTDOOR = /^(le |la |the )?(jardin( public(que)?| publique)?|public garden|parc|park|garden|beach|plage|حديقة( عامة)?|square)$/;
const ORG = /federation|\bligue\b|الرابطة|union sportive|\bcsa\b|\bultras\b|التراس|olympic committee|\bjeunesse sportif|\bassociation\b|الجمعية/;
const REAL_SPORT = /piscine|\bpool\b|مسبح|omni.?sport|multi.?sport|متعددة الرياضات|olymp|tennis|padel|plong|diving|equestr|hippi|patinoire|\btir\b|complexe|five|foot center|urban foot|cityfoot|arena/;
const PITCH = /^stade$|terrain de football|ملعب كرة|centre de sport adapte|complexe sportif|terrain de jeu$/;

// v: { name, category, website, contact_instagram, contact_phone, cover_image_url, organizer_id, last_curated_at }
// src: { category, rating, review_count } | null     override: { decision, to?, reason } | undefined
export function classify(v, src, override) {
  const out = (decision, rule, reason, to) => ({ decision, rule, reason, ...(to && to !== v.category ? { to } : {}) });
  if (override) return out(override.decision, 'reviewed', override.reason, override.to);
  const n = fold(v.name); const g = fold(src?.category); const c = v.category; const says = nameSays(n);
  const reviews = Math.max(src?.review_count ?? 0, v.review_count ?? 0);
  const ownContact = !!(v.website || v.contact_instagram);
  // Someone at Purday or its owner has already decided.
  if (v.organizer_id || v.last_curated_at) return out('keep', 'curated', 'checked by a person or run by its owner');

  if (FORCES.test(n) || (FORCES.test(g) && !/musee|museum|متحف/.test(n))) return out('hide', 'members-only', 'a club for members of the armed forces, not open to visitors');

  // agencies are organisers, not places (they live in the agency directory)
  if (AGENCY.test(g) && c !== 'travel') return out('recategorise', 'agency', 'a travel agency: listed with agencies', 'travel');
  if (c === 'travel') return out('keep', 'agency', 'a travel agency: shown in the agency directory and search, not among places to go');

  for (const [re, what] of NOT_A_PLACE) if (re.test(g)) {
    if (says.includes(c) || (says.length && says[0] !== 'culture')) return out('verify', 'conflict', `the source calls it ${what}, but its name says otherwise`);
    return ownContact || reviews >= 60 ? (reviews >= 500 && c === 'culture' ? out('verify', 'conflict', `the source calls it ${what}, yet it is widely visited`) : out('hide', 'not-a-place', what)) : out('hide', 'not-a-place', what);
  }
  if (['outdoor', 'culture', 'tourism'].includes(c) && RENTAL.test(n)) return out('hide', 'rental', 'a private holiday let, not a public place');

  // sport
  if (c === 'sports') {
    if (ORG.test(n) && !REAL_SPORT.test(n)) return out('hide', 'organisation', 'the address of a sports body or supporters, not somewhere to play or watch');
    if (/^magasin/.test(g)) return out('recategorise', 'shop', 'a shop', 'shopping');
    if (/salle de (gym|fitness)|studio pilates/.test(g) || (says.includes('wellness') && !/martiaux|karate|boxe/.test(g))) return out('recategorise', 'gym', 'gyms are listed under Wellness, so they are all found in one place', 'wellness');
    if ((PITCH.test(g) || (!g && /stade|stadium|ملعب/.test(n))) && !REAL_SPORT.test(n) && reviews < 40 && !ownContact) return out('hide', 'local-pitch', `an ordinary neighbourhood pitch (${reviews} reviews, no way to book or follow it)`);
    if (/club de football/.test(g) || /academ|اكاديمية/.test(n)) return reviews < 40 && !ownContact ? out('hide', 'organisation', 'a football club or youth academy, not open to visitors') : out('verify', 'members', 'a club or academy: can visitors join in?');
    if (/^club de sport|centre de sports d'aventure/.test(g) && !REAL_SPORT.test(n) && reviews < 40 && !ownContact) return out('verify', 'members', 'a club: can visitors join in?');
  }
  // open air
  if (c === 'outdoor' || c === 'tourism') {
    if (/غير مسموح للسباحة/.test(n)) return out('hide', 'unsafe', 'its own name says swimming is not allowed');
    if (GENERIC_OUTDOOR.test(n)) return reviews < 30 ? out('hide', 'map-point', 'an unnamed point on the map') : out('verify', 'name', 'a real place that needs its proper name');
    if (c === 'tourism' && /\bplage|beach|شاطئ/.test(n) && !/salle|club/.test(n)) return out('recategorise', 'beach', 'a beach', 'outdoor');
    if (c === 'outdoor' && /salle des fetes/.test(n)) return out('hide', 'not-a-place', 'a wedding hall, hired for private events');
  }
  if (c === 'nightlife') {
    if (/spa et bien|club de (sport|gym)/.test(g)) return out('recategorise', 'wellness', 'a spa or gym', 'wellness');
    if (/شاطئ|beach/.test(g) || /\bbeach\b/.test(n)) return out('recategorise', 'beach', 'a beach', 'outdoor');
  }
  if (c === 'hotel') {
    if (/materiel de camping/.test(g)) return out('recategorise', 'shop', 'a camping equipment shop', 'shopping');
    if (/restaurant|pizzeria|^cafe$/.test(g) && (/restaurant|\bcoffee\b/.test(n) || !NAME.hotel.test(n)) && !/^hotel/.test(n)) return out('recategorise', 'restaurant', 'a place to eat, not to stay', 'restaurant');
  }
  if (c === 'entertainment' && /magasin de jeux/.test(g)) return /shop|store|nintendo|particulier/.test(n) ? out('recategorise', 'shop', 'a video-game shop', 'shopping') : out('verify', 'conflict', 'may be a game shop or a games room');
  if (c === 'entertainment' && ORG.test(n) && reviews < 40 && !/centre de|cinema/.test(g)) return out('hide', 'organisation', "an association's office");
  if (c === 'shopping' && /supermarche|alimentaire/.test(g) && !/marche/.test(n) && reviews < 300) return out('hide', 'everyday-shop', 'an everyday grocery or supply shop');
  // only one class of evidence, and it says nothing about what this is
  if (!g && !says.length && !ownContact) return out('verify', 'thin', 'nothing yet confirms what this is');
  return out('keep', 'fits', 'somewhere people go, in the right category');
}

const DUPE_STOP = /\b(le|la|les|the|de|du|des|d|el|al|restaurant|cafe|hotel|plage|beach|parc|jardin|agence|voyages?|alger|algiers|algerie)\b/g;
const key = (n) => fold(n).replace(/[^\p{L}\p{N}]+/gu, ' ').replace(DUPE_STOP, ' ').replace(/\s+/g, ' ').trim();
const metres = (a, b) => { const k = Math.PI / 180; const x = (b.longitude - a.longitude) * k * Math.cos(((a.latitude + b.latitude) / 2) * k); return Math.hypot(x, (b.latitude - a.latitude) * k) * 6371000; };
// Same name, same kind, on the same spot. The better-documented one stays.
export function duplicates(rows, score) {
  const by = new Map(); const out = [];
  for (const r of rows) { const k = key(r.name); if (k.length < 3 || r.latitude == null) continue; const id = `${r.category}|${k}`; (by.get(id) ?? by.set(id, []).get(id)).push(r); }
  for (const g of by.values()) { if (g.length < 2) continue; g.sort((a, b) => score(b) - score(a)); for (let i = 1; i < g.length; i += 1) { const keep = g.slice(0, i).find((x) => !out.some((o) => o.row === x) && metres(x, g[i]) <= 150); if (keep) out.push({ row: g[i], keep, metres: Math.round(metres(keep, g[i])) }); } }
  return out;
}
