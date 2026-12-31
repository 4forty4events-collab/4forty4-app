// node scripts/discovery.test.mjs: pure parts of the destination discovery engine, with
// cases taken from the real Algiers runs of 2026-12-22.
import { nameSimilarity, nameKey, phoneKey, classifyUrl, addPlaceWords, weakName } from '../tools/discovery/lib/normalize.mjs';
import { splitCircle, metres, inGeometry, hexCircles } from '../tools/discovery/lib/geo.mjs';
import { validateCoords, matchOne, verdictOf, GeoIndex, communeFromAddress } from '../tools/discovery/lib/quality.mjs';
import { parsePage, offersFrom } from '../tools/discovery/lib/enrich.mjs';
import { groupOf } from '../tools/discovery/lib/categories.mjs';
import { moneyIn, rowsFromOcr, factsFrom, eventsIn, parseDate, mergeArabic, offerKind } from '../tools/discovery/lib/extract.mjs';
import { typeFromCategory, typeFromName, offeringsInText, plausible } from '../tools/discovery/lib/taxonomy.mjs';
import { tokenOverlap } from '../tools/discovery/lib/audit.mjs';
import { priceOf, tokensOf, pricedItems, lineItems, validMenu, menuLinks, jsonLdMenu } from '../tools/discovery/lib/menus.mjs';
import { pixelKind, finalKind, STOCK, imageOfferings } from '../tools/discovery/lib/vision.mjs';
import { destinationOf, priceBasis, salePrice } from '../tools/discovery/lib/packages.mjs';
import { namesAgree, kindsAgree, isDestination, photoStatus, tierOf, setPlaceWords } from '../tools/discovery/lib/dataset.mjs';
import { latestDate } from '../tools/discovery/lib/extract.mjs';
import { catalogueCategory, batchSql, parseCliJson, agencyDescription } from '../tools/discovery/lib/publish.mjs';
import { nameInText, FREE, NO_CREDIT } from '../tools/discovery/lib/images.mjs';
import { SWEEP_TERMS, TENANT_TERMS } from '../tools/discovery/lib/sweep.mjs';
import { handleOf, handleAgreement, classify, suitability, publishable, categoryFit } from '../tools/discovery/lib/instagram.mjs';
import { ownWords, namedOnSite } from '../tools/discovery/lib/tenant-tier.mjs';
import { siteCoords, sitePhones, siteNames, streetsAgree, level } from '../tools/discovery/lib/firstparty.mjs';
import { DatabaseSync } from 'node:sqlite';

let p = 0, f = 0; const ok = (n, c, d = '') => { c ? p++ : (f++, console.log('FAIL', n, d)); };
addPlaceWords(['Kouba', 'Hydra', 'Ben Aknoun', 'Bab El Oued']);

// names
ok('same restaurant, different wording', nameSimilarity('Restaurant festif Les Twins.', 'RESTAURANT TWINS') >= 0.9);
ok('café vs sports complex sharing a surname is weak', nameSimilarity('Café Ghermoul', 'Sports Complex Ahmed Ghermoul') < 0.95);
ok('"Alger" alone is not evidence', nameSimilarity('Alger', 'Alger center') <= 0.6 && weakName('Café Alger Centre'));
ok('place word does not make a match', nameSimilarity('Alger Tours', 'Taylor Burgers&Drink’s Alger') < 0.7);
ok('Arabic folding: alef and taa marbuta', nameKey('مطعم الأصالة') === nameKey('مطعم الاصاله'));
ok('accents ignored', nameSimilarity('Hôtel Essafir', 'Hotel Essafir') >= 0.95);
ok('neighbourhood name ignored', nameKey('Pizzeria Kouba Napoli') === 'napoli');
// phones and links
ok('0-prefixed mobile', phoneKey('0661 81 06 22') === '+213661810622');
ok('+213 with leading 0', phoneKey('+213 (0) 21 63 12 34') === '+21321631234');
ok('too short is null', phoneKey('12 34') === null);
ok('facebook web. prefix', classifyUrl('https://web.facebook.com/AlgeriaTours16').kind === 'facebook');
ok('own site', classifyUrl('http://www.dunevoyages.com/').kind === 'website');
// geometry
const c = { lat: 36.75, lng: 3.05 }; const kids = splitCircle(c, 2000);
let worst = 0; for (let a = 0; a < 360; a += 3) for (const r of [0, 0.5, 1]) { const q = { lat: c.lat + Math.sin(a * Math.PI / 180) * 2000 * r / 111320, lng: c.lng + Math.cos(a * Math.PI / 180) * 2000 * r / (111320 * Math.cos(c.lat * Math.PI / 180)) }; worst = Math.max(worst, Math.min(...kids.map((k) => metres(k, q) - k.r))); }
ok('split circles cover the parent', worst <= 0.5, worst);
const square = { type: 'Polygon', coordinates: [[[3, 36.7], [3.1, 36.7], [3.1, 36.8], [3, 36.8], [3, 36.7]]] };
ok('point in polygon', inGeometry({ lat: 36.75, lng: 3.05 }, square) && !inGeometry({ lat: 36.85, lng: 3.05 }, square));
const hc = hexCircles(square, 2500); ok('hex grid covers a 9x11 km square with a handful of circles', hc.length >= 4 && hc.length <= 20, hc.length);
// coordinates
ok('placeholder point: 15 listings, no street addresses', validateCoords({ lat: 36.753848, lng: 3.058715, address: 'Q335+GFP, Alger' }, { geometry: square, centres: [], sharedCount: 15, sharedPlusOnly: 12 }).flag === 'placeholder_point');
ok('plus-code address alone is fine', validateCoords({ lat: 36.75, lng: 3.05, address: 'Q367+5QC, Alger Centre' }, { geometry: square, centres: [], sharedCount: 1, sharedPlusOnly: 1 }).flag === 'ok');
ok('exactly on a search centre', validateCoords({ lat: 36.75, lng: 3.05 }, { geometry: square, centres: [{ lat: 36.750008, lng: 3.05 }], sharedCount: 1 }).flag === 'search_centre');
ok('10 m from a centre with only a plus code: search centre', validateCoords({ lat: 36.75, lng: 3.05, address: 'P2QQ+Q6P, Alger' }, { geometry: square, centres: [{ lat: 36.75009, lng: 3.05 }], sharedCount: 1 }).flag === 'search_centre');
ok('10 m from a centre with a street address (Les Twins): genuine', validateCoords({ lat: 36.75, lng: 3.05, address: '76 Rue Mohamed Belouizdad' }, { geometry: square, centres: [{ lat: 36.75009, lng: 3.05 }], sharedCount: 1 }).flag === 'ok');
ok('3.4 km past a simplified coastline: boundary edge, still located', validateCoords({ lat: 36.8305, lng: 3.05 }, { geometry: square, centres: [], sharedCount: 1 }).flag === 'boundary_edge');
ok('commune from address, alias and Arabic', communeFromAddress('Q335+GFP, Alger Centre 16000', ['Kouba']) === 'Alger Centre' && communeFromAddress('حي 5 جويلية، باب الوادي', []) === 'Bab Al Wadi' && communeFromAddress('Cité X, Bir Mourad Raïs', ['Bir Mourad Rais', 'Rais Hamidou']) === 'Bir Mourad Rais');
ok('2 km outside, address names an Algiers commune: boundary edge', validateCoords({ lat: 36.8305, lng: 3.05, address: 'Les Sablettes, Hussein Dey' }, { geometry: square, centres: [], sharedCount: 1, communeNames: ['Hussein Dey', 'Kouba'] }).flag === 'boundary_edge');
ok('2 km outside, address names a neighbouring town: outside region', validateCoords({ lat: 36.8305, lng: 3.05, address: 'P9GW+MPM, Unnamed Road, Boudouaou' }, { geometry: square, centres: [], sharedCount: 1, communeNames: ['Hussein Dey', 'Kouba'] }).flag === 'outside_region');
ok('"Algerie" is not the province', validateCoords({ lat: 36.8305, lng: 3.05, address: 'Koléa, Algérie' }, { geometry: square, centres: [], sharedCount: 1, communeNames: ['Hussein Dey'] }).flag === 'outside_region');
ok('far outside the province', validateCoords({ lat: 36.9, lng: 3.05 }, { geometry: square, centres: [], sharedCount: 1 }).flag === 'outside_region');
// matching
const cat = [{ venue_id: 'v1', name: 'Sofitel Algiers Hamma Garden', category: 'hotel', lat: 36.746, lng: 3.07, phone_key: '+21321685210' },
  { venue_id: 'v2', name: 'RESTAURANT TWINS', category: 'restaurant', lat: 36.76, lng: 3.05, phone_key: null }];
const idx = new GeoIndex(cat); const byPhone = new Map(cat.filter((v) => v.phone_key).map((v) => [v.phone_key, [v]]));
ok('restaurant inside a hotel sharing its phone: review, not merge', verdictOf(matchOne({ place_id: 'x', name: 'EL MORDJANE', category: 'Restaurant', lat: 36.7461, lng: 3.0701, phone_key: '+21321685210', coord_flag: 'ok' }, idx, new Map(), byPhone)) === 'possible');
ok('same name 5 m away: duplicate', verdictOf(matchOne({ place_id: 'y', name: 'Restaurant festif Les Twins.', category: 'Restaurant', lat: 36.76004, lng: 3.05, coord_flag: 'ok' }, idx, new Map(), new Map())) === 'duplicate');
ok('placeholder location never name-matches', matchOne({ place_id: 'z', name: 'RESTAURANT TWINS', category: 'Restaurant', lat: 36.76, lng: 3.05, coord_flag: 'placeholder_point' }, idx, new Map(), new Map()) === null);
ok('category groups', groupOf('Agence de voyages') === 'agency' && groupOf('Salon de thé') === 'food' && groupOf('École des beaux-arts') === 'education');
// enrichment parsing
const html = `<html><head><title>Dune Voyages</title><meta name="description" content="Agence de voyages à Alger"><script type="application/ld+json">{"@type":"TravelAgency","telephone":"+213 21 00 00 00","openingHours":"Su-Th 09:00-17:00"}</script></head>
<body><a href="mailto:contact@dunevoyages.com">mail</a><a href="https://www.facebook.com/dunevoyages">fb</a><a href="/catalogue.pdf">Catalogue</a><a href="/nos-offres">Nos offres</a>
<h3>Timimoun, entre ciel et dunes</h3><p>5 jours / 4 nuits</p><p>62 000 DZD</p><h3>Contact</h3><p>Tel 0550 12 34 56</p></body></html>`;
const pg = parsePage(html, 'https://www.dunevoyages.com/');
ok('page: email, phone, social, pdf, internal offer link', pg.emails.has('contact@dunevoyages.com') && pg.phones.has('+213550123456') && [...pg.socials][0]?.includes('facebook.com/dunevoyages') && [...pg.pdf][0]?.endsWith('/catalogue.pdf') && pg.internal.some((l) => /nos-offres/.test(l.url)));
ok('page: structured opening hours kept', pg.jsonld.some((x) => x.openingHours));
const offers = offersFrom(pg, 'https://www.dunevoyages.com/');
ok('offer: title, destination, price and duration from the page', offers.length === 1 && offers[0].destination === 'Timimoun' && offers[0].price_value === 62000 && /4 nuits|5 jours/.test(offers[0].dates_text ?? ''), JSON.stringify(offers));
ok('booking-engine search page prices are dynamic, not packages', offersFrom(pg, 'https://x.dz/hotel?du=2026-12-25')[0]?.kind === 'dynamic_price');
ok('an offer on a page dated 2016 is possibly stale, not published', offersFrom(parsePage('<h3>Istanbul La Magnifique (2016)</h3><p>122000DA</p>', 'https://a.dz/'), 'https://a.dz/')[0]?.kind === 'possibly_stale');
ok('a year beside DA is not a price', offersFrom(parsePage('<h3>Hurghada 2026</h3><p>Hurghada DA 2026</p>', 'https://a.dz/'), 'https://a.dz/').length === 0);
ok('a real price beside a year is kept', offersFrom(parsePage('<h3>Hurghada 2026</h3><p>Sejour 2026 : 185000 DA</p>', 'https://a.dz/'), 'https://a.dz/')[0]?.price_value === 185000);
ok('a 2026 offer stays published', offersFrom(parsePage('<h3>Voyage Organisé Doha 2026</h3><p>265 000 DA</p>', 'https://a.dz/'), 'https://a.dz/')[0]?.kind === 'published');
ok('a price with no trip words nearby is not an offer', offersFrom(parsePage('<p>Livraison gratuite dès 5 000 DA</p>', 'https://a.dz/'), 'https://a.dz/').length === 0);

// catalogue intelligence: extraction from OCR / PDF text
ok('menu prices of 3 digits are read', moneyIn('Pizza Margherita ..... 800 DA')[0]?.value === 800);
ok('a year beside DA is not a price', moneyIn('Hurghada 2026 DA 2026').length === 0);
ok('OCR words on one baseline join into a row', rowsFromOcr([{ text: 'Pizza Margherita', x: 30, y: 118, h: 37 }, { text: '800 DA', x: 406, y: 120, h: 29 }, { text: 'MENU', x: 30, y: 38, h: 29 }]).join('|') === 'MENU|Pizza Margherita 800 DA');
const fx = factsFrom(['MENU DU JOUR', 'Pizza Margherita 800 DA', 'Chawarma poulet 450 DA', 'Tel: 0550 12 34 56']);
ok('menu rows become menu items', fx.facts.filter((x) => x.kind === 'menu_item').length === 2 && fx.facts.some((x) => x.kind === 'phone'));
const tx2 = factsFrom(['OMRA RAMADAN 2026', 'Hôtel 5 étoiles 15 nuits', '285 000 DA', 'Départ 12 mars 2026']);
ok('a dated trip advert becomes a package, current year', tx2.facts.some((x) => x.kind === 'package' && x.price_value === 285000) && tx2.freshness === 'current_year');
ok('an advert without a year is undated, never current', factsFrom(['Istanbul 7 nuits', '185 000 DA']).freshness === 'undated');
ok('an advert dated 2023 is stale', factsFrom(['Istanbul 2023', '185 000 DA']).freshness === 'stale');
// taxonomy
ok('Club de sport is a sports place, not transport', typeFromCategory('Club de sport')?.kind === 'sport_wellness');
ok('Arabic hotel category', typeFromCategory('فندق')?.type === 'hotel');
ok('Salle des fêtes is an events venue', typeFromCategory('Salle des fêtes')?.kind === 'events');
ok('Restauration rapide is fast food', typeFromCategory('Restauration rapide')?.type === 'fast_food');
ok('strong name word', typeFromName('Hôtel Nelson') === 'hotel' && typeFromName('Nelson') === null);
ok('hotel text yields pool, spa, restaurant', ['swimming_pool', 'spa', 'restaurant_on_site'].every((k) => offeringsInText('Piscine extérieure, spa et deux restaurants').some((o) => o.key === k)));
ok('a café footer cannot give a café a pool', !plausible('food', 'facility', 'swimming_pool') && plausible('stay', 'facility', 'swimming_pool'));
// duplicates
ok('trade words do not make two pharmacies one', tokenOverlap('PHARMACIE A. MISRAOUI', 'Pharmacie BECIRI Khaled') === 0);
ok('same distinctive name overlaps fully', tokenOverlap('Ricordi Burgers', 'Ricordi food') === 1);
// images
ok('flat, few-colour image is a graphic', pixelKind({ flat: 0.49, colours: 1076, top5: 0.6 }) === 'graphic' && pixelKind({ flat: 0.483, colours: 384, top5: 0.739 }) === 'graphic');
ok('black-and-white and hazy photos are photos, not graphics', pixelKind({ flat: 0.091, colours: 148, top5: 0.305 }) === 'photo' && pixelKind({ flat: 0.038, colours: 386, top5: 0.138 }) === 'photo' && pixelKind({ flat: 0.121, colours: 32, top5: 0.303 }) === 'photo' && pixelKind({ flat: 0.046, colours: 96, top5: 0.399 }) !== 'photo');
ok('dark real photo with some flat areas is a photo', pixelKind({ flat: 0.225, colours: 605 }) === 'photo');
ok('text-heavy graphic with a package is a poster', finalKind('graphic', 200, [{ kind: 'package' }]) === 'poster');
ok('stock agencies are recognised', STOCK.test('https://x/GettyImages-483097950.jpg') && !STOCK.test('https://hotel.dz/piscine.jpg'));

const today = new Date(Date.UTC(2026, 11, 23));
ok('French dates parse', parseDate('Concert le 31 décembre 2026')?.toISOString().slice(0, 10) === '2026-12-31' && parseDate('Soirée 05/01/2027')?.toISOString().slice(0, 10) === '2027-01-05');
ok('upcoming events kept, past events flagged', (() => { const e = eventsIn(['Réveillon du nouvel an 31 décembre 2026', 'Exposition 12 mars 2025', 'Menu du jour'], today); return e.length === 2 && e[0].upcoming && !e[1].upcoming; })());
// Arabic text and image evidence (hand-checked sample, 2026-12-23)
ok('website prices in Arabic dinars', offersFrom(parsePage('<h3>عمرة رمضان 2026</h3><p>رحلة 15 ليلة 285000 دج</p>', 'https://a.dz/'), 'https://a.dz/')[0]?.price_value === 285000);
ok('prices in Arabic dinars are read', moneyIn('بيتزا مارغريتا 800 دج')[0]?.value === 800 && moneyIn('1500 DAB').length === 0);
const arRows = mergeArabic([{ text: 'بيتزا مار غريتا 8٥٥ دج', x: 870, y: 100, h: 35 }, { text: 'عمرة رمضان بسعردج', x: 870, y: 250, h: 35 }, { text: 'EL-DJAZAiR', x: 600, y: 400, h: 30 }],
  [{ text: 'e 800 EDE JU I', x: 559, y: 102, h: 33 }, { text: '285000', x: 362, y: 252, h: 29 }]);
ok('Arabic words take the digits Windows OCR read on the same line', arRows[0] === 'بيتزا مار غريتا 800 دج' && arRows[1] === 'عمرة رمضان بسعر 285000 دج' && arRows.length === 2);
ok('an Arabic menu line becomes a menu item, an Umrah line a package', (() => { const f = factsFrom(arRows).facts; return f.some((x) => x.kind === 'menu_item' && x.price_value === 800) && f.some((x) => x.kind === 'package' && x.price_value === 285000); })());
const pool = [{ k: 'swimming_pool', s: 0.66 }, { k: 'terrace', s: 0.27 }];
ok('a gallery photo is evidence', imageOfferings(pool, { width: 1920, height: 1280, placeKind: 'stay' }).length === 1);
ok('a teaser card under 600 px is not evidence', imageOfferings([{ k: 'nature', s: 0.30 }, { k: 'garden_park', s: 0.1 }], { width: 436, height: 290, placeKind: 'stay' }).length === 0);
ok('a collage is not evidence of one facility', imageOfferings([{ k: 'collage', s: 0.5 }, { k: 'spa', s: 0.3 }], { width: 800, height: 800 }).length === 0);
ok('adverts whose departures have all passed are expired', (() => { const T = new Date(Date.UTC(2026, 11, 23)); return offerKind('du 10/07 au 20/07/2026 du 19/08 au 29/08/2026', 'current_year', T) === 'expired' && offerKind('رحلات 19 و 21 ديسمبر 2026', 'current_year', T) === 'expired' && offerKind('Départ 12 mars 2027', 'undated', T) === 'published' && offerKind('Istanbul 185 000 DA', 'undated', T) === 'undated_advert'; })());
ok('a casino advert or 3D render is not evidence', imageOfferings([{ k: 'casino', s: 0.5 }, { k: 'hotel_lobby', s: 0.34 }], { width: 1280, height: 714, placeKind: 'stay' }).length === 0 && imageOfferings([{ k: 'karting', s: 0.7 }, { k: 'football', s: 0.1 }], { width: 960, height: 717, placeKind: 'entertainment' })[0]?.def[2] === 'karting');
ok('a café photo cannot give a café a pool', imageOfferings(pool, { width: 1920, height: 1280, placeKind: 'food' }).length === 0);

// travel packages (real agency pages, 2026-12-23)
ok('sale price: the second price after a struck-through one', salePrice('Découvrir Sharm El Sheikh · 250.000 DA 210.000 DA · -24% · Mode', '250.000 DA') === 210000 && salePrice('Istanbul 129.000 da par personne', '129.000 da') === null);
ok('price basis is read from the words beside the price', priceBasis('Tarif du Voyage : 129.000 da par personne en Chambre double /triple') === 'per_person_double_or_triple' && priceBasis('-Tarif Chambre SINGLE : 167.000 da') === 'single_room' && priceBasis('Tarif Enfant entre 2 et 12 ans : 109.000 da') === 'child' && priceBasis('Bébé de 0 à 2 ans : 26000DA') === 'infant' && priceBasis('Istanbul 185 000 DA') === null);
ok('destinations in French, English and Arabic', destinationOf('عمرة سبتمبر')?.country === 'Saudi Arabia' && destinationOf('Séjour Découverte Istanbul & Bosphore')?.label === 'Istanbul' && destinationOf('BOOM TUNISIE VACANCES')?.country === 'Tunisia' && destinationOf('رحلة الى جانت')?.domestic === true && destinationOf('Package Tous les packages') === null);
ok('abbreviated French months are dates', latestDate('7 avr. 2025 — VOYAGE')?.toISOString().slice(0, 10) === '2025-04-07' && latestDate('3 juil 2026')?.getUTCMonth() === 6 && latestDate('2 juin 2027')?.getUTCMonth() === 5);
// destination dataset (hand-checked samples of publication_ready, 2026-12-23)
setPlaceWords(['zeralda', 'kouba', 'cheraga']);
ok('names agree on distinctive words, not on commune or trade words', namesAgree('Tamarix Voyages', 'Tamarix voyage') === true && namesAgree('LORA FOOD', 'Lora') === true && namesAgree("O'kebab Zeralda", 'Golden piece Zeralda') === false && namesAgree('Centre Commercial Café Nadri', 'Centre Commercial Ouarsen El Fath') === false && namesAgree('Bellanta', 'Tortilla´s') === false);
ok('numbered branches are different places; other scripts need a person', namesAgree('النكهة الشامية 2', 'النكهة الشامية 1 one') === false && namesAgree('RESTAURANT EL WAHA EL CHAMIA', 'مطعم الواحة الشامية') === 'script');
ok('a café cannot borrow a mosque, cinema or school record', !kindsAgree('food', 'place_of_worship', 'مسجد الفجر') && !kindsAgree('food', 'cinema', "Cinema l'Atlas") && !kindsAgree('agency', 'education', 'Nour Formation') && !kindsAgree('food', 'oral_and_maxillofacial_surgery', 'Cabinet Dentaire') && kindsAgree('agency', 'travel_service', 'Azur voyages') && kindsAgree('food', 'pizza_restaurant', 'Pizza Nova'));
ok('wedding halls, car hire, groceries and stationers are not destinations', !isDestination('food', 'restaurant', 'Salle de dîner Yasmine قاعة الأفراح') && !isDestination('agency', 'car_rental', 'Car Rapide') && !isDestination('shopping', 'market', 'Supérette Al Baraka') && !isDestination('shopping', 'bookshop', 'Papeterie Atlas') && isDestination('food', 'restaurant', 'Le Belvédère') && isDestination('shopping', 'shopping_mall', 'NORD MALL') && !isDestination('shopping', 'shopping_mall', 'LUMA STORE ALGER'));
ok('photos never decide qualification; availability is its own field', photoStatus([]).photo_availability === 'none' && photoStatus([{ kind: 'graphic', width: 800, height: 600 }]).photo_availability === 'other_visual' && photoStatus([{ kind: 'photo', width: 1280, height: 853 }]).photo_availability === 'own_site_photo' && photoStatus([{ kind: 'photo', width: 1280, height: 853, shared: true }]).photo_availability === 'other_visual');
ok('tiers', tierOf({ status: 'verified', located: true, blockers: [] }) === 'publication_ready' && tierOf({ status: 'verified', located: true, blockers: ['x'] }) === 'verified' && tierOf({ status: 'needs_review', located: false, proposed_position: null, blockers: [] }) === 'unlocated' && tierOf({ status: 'needs_review', located: false, proposed_position: {}, blockers: [] }) === 'needs_review' && tierOf({ status: 'outside_region', located: true, blockers: [] }) === 'outside_algiers');

// production import (tools/discovery/lib/publish.mjs)
ok('catalogue categories from discovery types; agencies are not venues', catalogueCategory('food', 'pastry_shop') === 'cafe' && catalogueCategory('food', 'pizzeria') === 'restaurant' && catalogueCategory('sport_wellness', 'spa_hammam') === 'wellness' && catalogueCategory('sport_wellness', 'gym') === 'sports' && catalogueCategory('stay', 'hostel') === 'hotel' && catalogueCategory('agency', 'travel_agency') === null);
ok('import SQL never updates or deletes, skips existing ids and near duplicates, escapes quotes', (() => { const s = batchSql([{ gid: 'g1', name: "L'Olivier", raw_category: 'restaurant', lat: 36.7, lng: 3.05, address: null, phone: null, website: null, instagram: null, attributions: [] }], 'b1'); return !/\bupdate\b|\bdelete\b/i.test(s) && /on conflict \(google_place_id\) do nothing/.test(s) && /st_dwithin\(/.test(s) && /L''Olivier/.test(s) && /category <> 'other'/.test(s); })());
ok('CLI JSON is read through its login line and update notice', parseCliJson('Initialising login role...\n{"rows":[{"gid":"a"}]}\nA new version of Supabase CLI is available').rows[0].gid === 'a');

// Algiers sweep 2: agencies, Google tier, images, sweep terms
ok('agency rows keep their tourism category through the loader and carry a description', (() => { const s = batchSql([{ gid: 'g2', name: 'Voyages Test', raw_category: 'tourism', lat: 36.7, lng: 3.05, address: null, phone: null, website: null, instagram: null, attributions: [], force_category: 'tourism', description: 'Travel agency. Offers published (checked 2026-12-23): Oran 9,000 DA.' }], 'b2'); return /coalesce\(c\.force_category, public\.resolve_category/.test(s) && /'tourism', 'Travel agency\. Offers/.test(s) && !/\bupdate\b|\bdelete\b/i.test(s); })());
ok('agency description lists current priced offers only, with the basis and the check date', (() => {
  const d = new DatabaseSync(':memory:'); d.exec('create table agency_packages (place_id text, destination text, price_dzd real, price_basis text, price_from integer, urls text, built_at text, freshness text, mentions integer)');
  const i = d.prepare('insert into agency_packages values (?,?,?,?,?,?,?,?,?)');
  i.run('a', 'Istanbul', 120000, 'per_person', 0, '["https://www.example-agency.dz/p"]', '2026-12-23 10:00', 'published', 3);
  i.run('a', 'Oran', 9000, 'per_couple', 1, '["https://www.example-agency.dz/q"]', '2026-12-23 10:00', 'published', 1);
  i.run('a', 'Paris', 300000, 'per_person', 0, '[]', '2026-12-23 10:00', 'expired', 9);
  i.run('a', 'Tunis', 50000, 'hotel_rate_unit_not_stated', 0, '[]', '2026-12-23 10:00', 'published', 9);
  const t = agencyDescription(d, 'a'); return agencyDescription(d, 'none') === null && /example-agency\.dz/.test(t) && /Istanbul 120,000 DA per person/.test(t) && /Oran from 9,000 DA per couple/.test(t) && !/Paris|Tunis/.test(t) && /checked 2026-12-23/.test(t);
})());
setPlaceWords(['kouba', 'hydra']);
ok('a Commons file must name the venue: distinctive words, not trade or commune words', nameInText('Café Zephyr Hydra', 'Zephyr cafe terrace 2019') && !nameInText('Café Zephyr Hydra', 'Hydra street view cafe') && !nameInText('Restaurant', 'Restaurant at night'));
ok('licences: CC0/PD need no credit, CC BY/BY-SA need credit, all-rights-reserved is not free', NO_CREDIT.test('CC0') && FREE.test('CC BY-SA 4.0') && !NO_CREDIT.test('CC BY-SA 4.0') && !FREE.test('All rights reserved'));
ok('sweep terms cover activities, hidden gems, food, stays, nightlife and tours in French and Arabic', (() => { const g = new Map(SWEEP_TERMS.map(([k, , t]) => [k, t])); return ['sweep:activity', 'sweep:hidden', 'sweep:food', 'sweep:stay', 'sweep:night', 'sweep:tours'].every((k) => g.get(k)?.length) && [...g.values()].flat().some((t) => /[؀-ۿ]/.test(t)) && new Set([...g.values()].flat()).size === [...g.values()].flat().length && TENANT_TERMS.includes('lounge'); })());
// Instagram intelligence (invented names)
ok('instagram handles: profile URLs and @names parse; posts, reels and the bare domain do not', handleOf('https://www.instagram.com/cafe_zephyr.dz/') === 'cafe_zephyr.dz' && handleOf('@Zephyr_Hydra') === 'zephyr_hydra' && handleOf('https://instagram.com/p/AbC123/') === null && handleOf('https://www.instagram.com/reel/x') === null && handleOf('https://instagram.com/') === null);
ok('a handle carries the venue name when a distinctive word runs inside it', handleAgreement('zephyrlounge_dz', 'Café Zephyr Hydra').score === 1 && handleAgreement('bestfood_alger', 'Café Zephyr Hydra').score === 0);
ok('own-website link + name in handle = official (never platform-verified); site link alone stays unconfirmed', classify([{ source: 'own_website' }], { score: 1 }, 1).status === 'official_unverified' && classify([{ source: 'own_website' }], { score: 0 }, 1).status === 'unconfirmed');
ok('a Google listing alone never makes an account official', classify([{ source: 'google_listing' }], { score: 1 }, 1).status === 'unconfirmed');
ok('one handle on many places: chain (name agrees) or unrelated (designer, directory)', classify([{ source: 'own_website' }], { score: 1 }, 6).status === 'chain_account' && classify([{ source: 'own_website' }], { score: 0 }, 6).status === 'unrelated');
ok('rights are a gate, not a score: a perfect photo without permission is not publishable', suitability({ visual: 100, fit: 1, identity: 1, width: 2000, height: 2000, takenAt: new Date().toISOString() }) >= 90 && !publishable({ stage: 'approved', identity_conf: 0.9 }, { status: 'not_requested' }) && publishable({ stage: 'approved', identity_conf: 0.9 }, { status: 'granted' }) && !publishable({ stage: 'evaluated', identity_conf: 0.9 }, { status: 'granted' }));
ok('category rubric: a promo flyer ranks below a dish photo for a restaurant', categoryFit('restaurant', 'Notre nouveau plat signature en terrasse') > categoryFit('restaurant', 'PROMO -30% livraison gratuite'));
// tenants named on the parent's own site
ok('tenant confirmation uses the tenant\'s own words, not the parent\'s', JSON.stringify(ownWords('Zephyr Lounge Hotel Orion', 'Hotel Orion')) === JSON.stringify(['zephyr']) && namedOnSite('Zephyr Lounge Hotel Orion', 'Hotel Orion', new Set(['zephyr', 'lounge'])) && !namedOnSite('Hotel Orion Restaurant', 'Hotel Orion', new Set(['orion'])));
ok('batch SQL: open-data and parent-site records get no Google Maps link, and tenants dedupe over 600 m without their parent suffix', (() => { const sql = batchSql([{ gid: 'parentsite:example.dz:zephyr', name: 'Zephyr – Orion Mall', raw_category: 'restaurant', lat: 36.7, lng: 3.0, attributions: [] }], 'b'); return /case when gid like 'osm:%' or gid like 'parentsite:%' then null/.test(sql) && /, 600, 'Algiers'\)/.test(sql) && /regexp_replace\(c\.name/.test(sql); })());
// first-party verification route (invented names)
ok('a tenant never takes its parent complex\'s identity: a restaurant cannot link to a mall or hotel record', !kindsAgree('food', 'shopping_mall', 'Orion Shopping Center') && !kindsAgree('food', 'hotel', 'Hotel Orion') && kindsAgree('shopping', 'shopping_mall', 'Orion Shopping Center') && kindsAgree('stay', 'hotel', 'Hotel Orion') && kindsAgree('food', 'restaurant', 'Zephyr'));
ok('coordinates the business publishes: JSON-LD geo, embedded Google maps and map links; outside Algeria ignored', (() => { const c = siteCoords('{"latitude": "36.7512","longitude":"3.0412"} <iframe src="https://www.google.com/maps/embed?pb=!1m18!2d3.0501234!3d36.7601234!2m3"></iframe> <a href="https://maps.google.com/?q=48.8566,2.3522">'); return c.length === 2 && c[0].how === 'JSON-LD geo' && Math.abs(c[1].lat - 36.7601234) < 1e-6 && Math.abs(c[1].lng - 3.0501234) < 1e-6; })());
ok('site phones normalise to the listing\'s phone key', sitePhones('Appelez-nous: 0555 12 34 56 <a href="tel:+213 21 91 22 33">').includes(phoneKey('0555123456')) && sitePhones('<a href="tel:+213 21 91 22 33">x</a>').includes(phoneKey('021912233')));
ok('site names come from title, og:site_name and JSON-LD', siteNames('<title>Zephyr | Accueil</title><meta property="og:site_name" content="Zephyr Lounge">').length === 2);
ok('a printed address confirms a pin only when it shares the street with the listing', streetsAgree('12 Rue des Glycines, Hydra', '12 Rue des Glycines, Hydra 16035') && !streetsAgree('Rue Didouche Mourad', '5 Boulevard Krim Belkacem') && !streetsAgree('Hydra, Alger', 'Hydra'));
ok('evidence levels: identity + location = B, identity only = C, nothing = D', level({ identity: 'x', location: 'y' }) === 'B' && level({ identity: 'x' }) === 'C' && level({}) === 'D');
ok('batch SQL: a tenant is not a near-duplicate of its parent of another category', /e\.category = coalesce\(c\.force_category/.test(batchSql([{ gid: 'g', name: 'Zephyr', raw_category: 'restaurant', lat: 36.7, lng: 3, attributions: [] }], 'b')));
// menus (invented menu, no real business)
ok('prices: DA, DZD and Arabic currency, thousands spaced', priceOf('1 200 DA') === 1200 && priceOf('DZD 595') === 595 && priceOf('850 دج') === 850 && priceOf('12') === null && priceOf('Zephyr') === null);
{
  const html = '<nav><a>Plats</a><a>Boissons</a><a>Desserts</a></nav><h2>Plats</h2><h3>Tajine Zephyr</h3><p>Agneau, pruneaux, amandes</p><span>DZD 1400</span><button>Ajouter au panier</button><h3>Couscous Glycine</h3><span>DZD 1200</span><h2>Boissons</h2><h3>Citronnade</h3><p>Citronnade</p><span>DZD 250</span><h3>Thé à la menthe</h3><span>DZD 150</span><h2>Desserts</h2><h3>Makrout</h3><span>DZD 200</span>';
  const it = validMenu(pricedItems(tokensOf(html)));
  ok('rendered menu page: items keep their section, description and price', it && it.length === 5 && it[0].section === 'Plats' && it[0].description === 'Agneau, pruneaux, amandes' && it[2].section === 'Boissons' && it[2].name === 'Citronnade' && !it[2].description && it[4].price === 200);
}
ok('text menu lines: name .... price DA with sections', JSON.stringify(lineItems('PIZZAS\nMargherita ...... 800 DA\nZephyr 1 100 DA')) === JSON.stringify([{ section: 'PIZZAS', name: 'Margherita', price: 800 }, { section: 'PIZZAS', name: 'Zephyr', price: 1100 }]));
ok('a page with two prices is not a menu', validMenu([{ name: 'Livraison', price: 200 }, { name: 'Zephyr', price: 900 }]) === null);
ok('menu links: carte/menu/pdf, never social', JSON.stringify(menuLinks('<a href="/carte">Notre carte</a><a href="https://instagram.com/x">menu</a><a href="/f/menu.pdf">PDF</a>', 'https://zephyr.dz/')) === JSON.stringify(['https://zephyr.dz/carte', 'https://zephyr.dz/f/menu.pdf']));
{
  const ld = '<script type="application/ld+json">' + JSON.stringify({ '@context': 'https://schema.org', '@type': 'Menu', hasMenuSection: [{ '@type': 'MenuSection', name: 'Bowls', hasMenuItem: [
    { '@type': 'MenuItem', name: 'Zephyr bowl', offers: { '@type': 'Offer', price: '1200', priceCurrency: 'DZD' } },
    { '@type': 'MenuItem', name: 'Gone bowl', offers: { '@type': 'Offer', price: '900', availability: 'https://schema.org/OutOfStock' } }] }] }) + '</script>';
  const items = jsonLdMenu(ld);
  ok('schema.org menu: section, name, price; out of stock skipped', items.length === 1 && items[0].section === 'Bowls' && items[0].name === 'Zephyr bowl' && items[0].price === 1200);
  ok('schema.org menu: a page without one gives nothing', jsonLdMenu('<p>Zephyr 900 DA</p>').length === 0);
}
console.log(`discovery: ${p} passed, ${f} failed`); process.exit(f ? 1 : 0);
