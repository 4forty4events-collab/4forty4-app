// Wishes written on 29 December 2026, BEFORE the engine was changed for them, from the subjects the owner
// listed and from public guides (see research/public-sources.md). The first run on this file is the honest
// one; later runs show what was learned from it. Same marks as measure.mjs.
//   node tools/scenarios/unseen.mjs > tools/scenarios/unseen.json
const L = [
  // student budget
  ['on est 4 étudiants, 500 da chacun, on veut juste manger un truc et rigoler', { b: 500, n: 4, w: 'friends' }], ['cheap things to do near the university of bab ezzouar between classes', { a: 'babezzouar', c: true }],
  ['3andi 400 da win nroh nched qahwa w nqra', { b: 400, k: ['coffee'] }], ['free museum on friday afternoon', { d: '2027-01-01', t: '14:30', k: ['museum'] }], ['وين نقدر نتغدى ب 600 دج', { b: 600, k: ['lunch'] }],
  // premium
  ['a special dinner somewhere elegant for our anniversary, budget is not a problem', { k: ['dinner'], m: ['chic'], o: 'celebration' }], ['spa puis restaurant haut de gamme à Hydra samedi', { k: ['spa', 'food'], a: 'hydra', d: '2027-01-02', m: ['chic'] }], ['luxury hotel with a pool', { k: ['hotel'], m: ['chic'] }],
  // outdoors, adventure
  ['I want to go diving', { k: ['adventure'] }], ['randonnée facile avec des débutants dimanche matin', { k: ['hike'], d: '2027-01-03', t: '09:30' }], ['paintball avec 10 collègues vendredi', { n: 10, d: '2027-01-01', k: ['games'] }], ['نحبو نمشيو في الغابة مع الأولاد', { k: ['hike'], w: 'family' }], ['where can I ride horses near algiers', { k: ['adventure'] }],
  // nature, scenery
  ['best spot to watch the sunset over the bay', { k: ['view'] }], ['un coin vert pour lire tranquillement', { k: ['park'], m: ['quiet'] }], ['belle plage pour marcher même en hiver', { k: ['beach'] }], ['بلاصة فيها منظر على البحر', { k: ['view'] }],
  // nightlife, social
  ['somewhere still open after 11pm to sit with friends', { t: '23:00', w: 'friends' }], ['un bar avec musique live ce soir', { d: '2026-12-28', k: ['live'] }], ['karaoke night with the girls', { k: ['live'], w: 'friends' }], ['new in algiers, where do people my age hang out', { m: ['social'] }], ['win nesahrou lyoum m3a s7abi', { k: ['night'], d: '2026-12-28', w: 'friends' }],
  // couples, friends, groups, families
  ['demande en mariage, un endroit avec vue', { k: ['view'], w: 'date' }], ['nous sommes deux familles avec 5 enfants, resto avec de l espace', { k: ['food'], w: 'family' }], ['birthday lunch for my grandmother, she walks slowly', { k: ['lunch'], o: 'birthday', w: 'family' }], ['team building pour 25 personnes', { n: 25, w: 'friends' }], ['خرجة مع مراتي بلا الأولاد', { w: 'date' }], ['things to do with a baby when it rains', { w: 'family', s: 'indoor' }], ['activité pour ados de 15 ans mercredi après-midi', { w: 'friends', d: '2026-12-30', t: '14:30' }],
  // full and several days
  ['museum in the morning, lunch by the sea, then the casbah', { k: ['museum', 'lunch', 'monument'], a: 'casbah' }], ['une journée complète : jardin d essai, déjeuner, musée puis coucher de soleil', { k: ['lunch', 'museum', 'view'] }], ['two days in algiers for the first time, what should I not miss', { o: 'visitors' }], ['programme pour samedi de 10h à 18h avec deux enfants', { d: '2027-01-02', t: '10:00', w: 'family' }], ['matin marché, midi poisson, après-midi café avec vue', { k: ['market', 'fish', 'coffee'] }],
  // spontaneous
  ['bored, what is open right now', { k: ['fun'] }], ['we have 2 hours before our train at Agha', { h: 2 }], ['quelque chose à faire maintenant à Kouba', { a: 'kouba' }], ['dabart nekhroj, win?', {}],
  // weather
  ['il fait froid, un endroit chaud avec un bon thé', { k: ['coffee'], s: 'indoor' }], ['il fait trop chaud pour marcher, on va où', { s: 'indoor' }], ['indoor activity for a stormy saturday', { s: 'indoor', d: '2027-01-02' }], ['sunny winter day, picnic idea', { k: ['park'], s: 'outdoor' }],
  // without a car
  ['restaurant près d une station de métro', { k: ['food'], v: 'transit' }], ['museum I can reach by tram', { k: ['museum'], v: 'transit' }], ['sortie en famille sans voiture samedi', { w: 'family', d: '2027-01-02', v: 'transit' }], ['café قريب من الميترو', { k: ['coffee'], v: 'transit' }], ['on n a pas de voiture, une plage accessible en bus', { k: ['beach'], v: 'transit' }], ['nroh b metro nakol pizza', { k: ['pizza'], v: 'transit' }],
  // cultural, educational, unusual
  ['ottoman palaces to visit', { k: ['monument'] }], ['visite éducative pour une classe de primaire', { k: ['monument'], w: 'family' }], ['art gallery then a quiet coffee', { k: ['gallery', 'coffee'], m: ['quiet'] }], ['un endroit insolite que même les algérois ne connaissent pas', { m: ['unusual'] }], ['متاحف للأطفال', { k: ['museum'], w: 'family' }], ['roman ruins', { k: ['monument'] }], ['learn to cook algerian food', {}],
  // refusing and correcting
  ['restaurant mais pas de fast food', { k: ['food'], x: ['fastfood'] }], ['not a mall, not a cafe, something different for sunday', { x: ['mall', 'coffee'], m: ['unusual'], d: '2027-01-03' }], ['un café sans chicha', { k: ['coffee'], x: ['shisha'] }], ['anywhere except the casbah, we did it already', {}],
  // very short
  ['tacos', { k: ['fastfood'] }], ['glace', { k: ['sweet'] }], ['sortie couple', { w: 'date' }], ['restau pas cher hydra', { k: ['food'], a: 'hydra', c: true }], ['cinéma', { k: ['cinema'] }], ['piscine femme', { k: ['pool'] }], ['kebda', {}],
  // typed fast
  ['restaurent italien a el biar', { k: ['italian'], a: 'elbiar' }], ['choses a fair a alger demain', { d: '2026-12-29' }], ['resto romantiqe pour ce soir', { m: ['romantic'], d: '2026-12-28' }], ['caffe with wifi to work', { k: ['coffee'] }],
];
console.log(JSON.stringify(L.map(([text, expect]) => ({ text, from: 'written 2026-12-29, before the engine was touched', asked_on: '2026-12-28', expect })), null, 0));
