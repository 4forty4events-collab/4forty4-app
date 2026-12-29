// A second set written on 29 December 2026 after the engine had been changed for unseen.mjs and BEFORE it was
// changed again. Its first run (measures.jsonl, "unseen2-first-run") is the honest figure for wishes nobody tuned.
// Five expected kinds were renamed after that run to the engine's own names (bowling, hammam, sport, shopping, levant).
//   node tools/scenarios/unseen2.mjs > tools/scenarios/unseen2.json
const L = [
  ['my parents are visiting from Setif next saturday, where should we take them', { d: '2027-01-02' }], ['un endroit calme pour réviser avec du wifi à kouba', { k: ['coffee'], a: 'kouba' }], ['وين نشرب قهوة قدام البحر', { k: ['coffee'] }], ['burger and a movie tonight', { k: ['burger', 'cinema'], d: '2026-12-28' }],
  ['idée sortie mercredi après midi avec un enfant de 6 ans', { w: 'family', d: '2026-12-30', t: '14:30' }], ['we are 6 and hungry, 1000 each, hydra', { n: 6, b: 1000, a: 'hydra' }], ['bowling samedi soir entre amis', { k: ['bowling'], w: 'friends', d: '2027-01-02' }], ['a quiet restaurant to talk with my father', { k: ['food'] }],
  ['couscous le vendredi midi', { k: ['traditional'], d: '2027-01-01' }], ['i just landed and have one evening in algiers', {}], ['déjeuner d affaires à cheraga demain 13h', { k: ['lunch'], d: '2026-12-29', t: '13:00' }], ['خرجة رومانسية بعد المغرب', { w: 'date', m: ['romantic'] }],
  ['where to watch the sunrise', { k: ['view'] }], ['musées ouverts le mardi', { k: ['museum'], d: '2026-12-29' }], ['something my teenage daughter and i would both enjoy', { w: 'family' }], ['nroho naklo pizza f draria', { k: ['pizza'] }],
  ['hammam traditionnel à la casbah', { k: ['hammam'], a: 'casbah' }], ['kayak or a boat trip this weekend', { k: ['adventure'] }], ['endroit pour fêter ma soutenance avec 15 personnes', { n: 15, o: 'celebration' }], ['old books and coffee', { k: ['coffee'] }],
  ['restaurant avec terrasse et parking à dely ibrahim', { k: ['food'], a: 'delyibrahim' }], ['alger en 2 jours, que voir absolument', {}], ['حديقة نظيفة للأطفال قريبة من القبة', { k: ['park'], w: 'family', a: 'kouba' }], ['where do locals eat fish near the port', { k: ['fish'] }],
  ['sortie gratuite dimanche', { d: '2027-01-03' }], ['a gym near the tram in bab ezzouar', { k: ['sport'], a: 'babezzouar' }], ['petit déjeuner copieux dimanche matin à hydra', { k: ['breakfast'], a: 'hydra', d: '2027-01-03', t: '09:30' }], ['dinner then a walk by the sea', { k: ['dinner', 'walk'] }],
  ['je veux surprendre ma copine', { w: 'date' }], ['نهار الجمعة مع العايلة نتغداو و نتفسحو', { w: 'family', k: ['lunch'], d: '2027-01-01' }], ['art gallery then dessert, budget 2000', { k: ['gallery', 'sweet'], b: 2000 }], ['escape game pour 5', { k: ['games'], n: 5 }],
  ['rooftop', { k: ['rooftop'] }], ['souvenirs artisanaux', { k: ['shopping'] }], ['rainy saturday with toddlers', { w: 'family', d: '2027-01-02' }], ['pas envie de cuisiner ce soir', { d: '2026-12-28' }], ['live music on thursday', { d: '2026-12-31' }], ['une balade à vélo', {}],
  ['restorant libanais', { k: ['levant'] }], ['cheap sushi hydra tomorow', { k: ['sushi'], a: 'hydra', d: '2026-12-29' }],
];
console.log(JSON.stringify(L.map(([text, expect]) => ({ text, from: 'written 2026-12-29, after the first unseen set was learned from', asked_on: '2026-12-28', expect })), null, 0));
