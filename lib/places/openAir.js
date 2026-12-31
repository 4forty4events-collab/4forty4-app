// Beaches, mountains, capes, passes, gorges, forests and town squares have no door and no opening
// hours. "Hours not confirmed" on a beach tells people to check something that does not exist.
//
// Read from the place's own name and category, never guessed: a garden, a zoo, ruins, a cave, a
// lighthouse museum or an amusement park has a gate, and stays "not confirmed" until its hours are found.
const AIR = /(^|[^\p{L}])(beach|plage|mount|mountains?|mont|djebel|jebel|cape|cap|pass|gorges?|canyon|waterfalls?|cascades?|forest|for[êe]t|plateau|islet|[îi]lot|lake|dunes?|coast|corniche|promenade|seafront|front de mer|esplanade|national park|parc national|peak|pic|bassin|port|harbou?r|fountain|fontaine|square|place|شاطئ|ساحة|جبل|غابة)(?=$|[^\p{L}])/iu;
const GATE = /mus[ée]e|museum|\bcaves?\b|grotte|garden|jardin|حديقة|\bzoo\b|amusement|attraction|aqua|water ?park|hotel|h[ôo]tel|resort|restaurant|caf[ée]|\bclub\b|\bspa\b|hammam|thermal|station|th[ée][âa]tre|theater|mosque|mosqu[ée]e|church|palace|palais|\bmall\b|shop|centre?\b|ruins|\bcamp|\bfort\b|\bdam\b|barrage|\bevents?\b|court\b|market|march[ée]/iu;

// Only where we know it holds: Zimbabwe's parks and falls are fenced, with gate times.
export function isOpenAir(v) {
  if (!v || !['outdoor', 'tourism'].includes(v.category) || v.market === 'ZW') return false;
  const name = String(v.title ?? v.name ?? ''); return AIR.test(name) && !GATE.test(name);
}
