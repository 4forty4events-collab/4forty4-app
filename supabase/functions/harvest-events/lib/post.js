// An organiser's own public post ("SNOW HIKE – TALA GUILEF, dimanche 27 décembre, 2500 DA") as a
// structured outing. Pure: no network, no AI, no guessing.
//
//   readPost({ caption, url, postedAt, taken }, { now }) -> { kind, why, item }
//     kind   excursion   a trip people can join, with its item
//            several     a post that advertises more than one trip: a person splits it
//            general     news from the organiser: thanks, a contest, how to book, photos
//            irrelevant  nothing about a trip
//   comparePost(item, known) -> { verdict, event_id, note, of }: new, updated or duplicate
//
// Every field is the post's own words. What the post does not say stays null and, when a visitor
// would need it, becomes a problem for a person. A post is the organiser speaking: it shows what
// they announced, not that the trip was checked by anyone.
import { DAYWORD, WORD, dayOf, fold as base, iso, monthOf, statusIn } from './listing.js';
import { abroadIn, english, placeIn } from './places.js';

const fold = (t) => base(t).replace(/ة/g, 'ه');
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufffd]/g;
const PICTO = /[\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\ufe0f\u20e3\u2b05\u27a1\u25aa-\u25ff\u2b00-\u2bff\u2022]/gu;
const tidy = (l) => l.replace(INVISIBLE, '').replace(PICTO, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—•*·.,;:|)✔✅]+/, '').replace(/[\s\-–—•*|:]+$/, '').trim();
export const postLines = (caption) => String(caption ?? '').split(/\r?\n/).map(tidy);
const DAY_MS = 864e5; const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const shift = (d, n) => ymd(Date.parse(d) + n * DAY_MS);

// ---- dates. A post says "vendredi 26 juin": the year is the first one after it was posted, and
// only when the weekday agrees is that certain.
const OPEN = 200; // a trip is announced at most this many days ahead
export function postDates(text, { postedAt, now = Date.now() } = {}) {
  const s = base(text); const from = ymd(postedAt ? Date.parse(postedAt) - 2 * DAY_MS : now - 2 * DAY_MS); const out = []; const D = '(\\d{1,2})(?:er|eme|st|nd|rd|th)?'; const M = `(${WORD})\\.?`; const W = `(?:(${DAYWORD})\\s*,?\\s*(?:le\\s+)?)?`;
  const taken = []; const free = (a, b) => !taken.some(([x, y]) => a < y && b > x); let m;
  const put = (wd, d, mo, y, at, len, share) => {
    if (!free(at, at + len) && !share) return null;
    if (+d === 1 && mo === 5 && !y && wd == null) return null; // "1er Mai" is a square in Algiers where buses leave from
    const given = !!y; let start = y ? iso(y, mo, d) : [0, 1].map((k) => iso(+from.slice(0, 4) + k, mo, d)).find((v) => v && v >= from) ?? null;
    if (!start) return null;
    const wrong = wd != null && dayOf(wd) !== new Date(start).getUTCDay();
    const far = !given && Date.parse(start) - Date.parse(from) > OPEN * DAY_MS;
    const o = { date: start, at, given, weekday: wd != null, wrong, far }; out.push(o); if (!share) taken.push([at, at + len]); return o;
  };
  const run = (re, f) => { const r = new RegExp(re, 'g'); while ((m = r.exec(s))) f(m); };
  const TO = '\\s*(?:-+>?|→|au|to|until|الى|حتى)\\s*(?:le\\s+)?';
  // "du jeudi 2 au dimanche 5 juillet 2026", "du 30 décembre au 2 janvier"
  run(`${W}(?<!\\d)${D}(?:\\s+${M})?(?:\\s+(20\\d\\d))?${TO}${W}${D}\\s+${M}(?:\\s*,?\\s*(20\\d\\d))?`, (x) => {
    const mb = monthOf(x[7]); const ma = x[3] ? monthOf(x[3]) : mb; if (!free(x.index, x.index + x[0].length)) return;
    const b = put(x[5], x[6], mb, x[8], x.index, x[0].length); if (!b) return;
    const y = x[4] ?? (x[8] ? (ma > mb ? +x[8] - 1 : +x[8]) : null); let a = put(x[1], x[2], ma, y, x.index, 0, true); if (!a) return;
    if (!y && a.date > b.date) { out.splice(out.indexOf(a), 1); const start = iso(+b.date.slice(0, 4) - (ma > mb ? 1 : 0), ma, x[2]); if (!start || start > b.date) return; a = { ...a, date: start }; out.push(a); }
    a.end = b.date; b.isEnd = true; b.at += 1;
  });
  run(`${W}(?<!\\d)${D}\\s+${M}(?:\\s*,?\\s*(20\\d\\d))?`, (x) => put(x[1], x[2], monthOf(x[3]), x[4], x.index, x[0].length));
  run(`${W}(?<![a-z])${M}\\s+${D}(?!\\s*(?:h|:|\\d|km|da|%))(?:\\s*,?\\s*(20\\d\\d))?`, (x) => put(x[1], x[3], monthOf(x[2]), x[4], x.index, x[0].length));
  run(`${W}(?<!\\d)(\\d{1,2})[/.-](\\d{1,2})[/.-](20\\d\\d)`, (x) => put(x[1], x[2], x[3], x[4], x.index, x[0].length));
  return out.sort((a, b) => a.at - b.at);
}
const BLURB = /^.{0,60}?(?:تقدم لكم|يقدم لكم|تنظم لكم)[^\n]*?(?=رحل[ةه])/; const WHEN_TAIL = new RegExp(`\\s*[-–—,:]?\\s*(?:du|le|ce|pour ce|from|on|يوم)?\\s*(?:${DAYWORD})?\\s*\\d{1,2}(?:er)?(?:\\s*(?:au|-|to)\\s*(?:${DAYWORD})?\\s*\\d{1,2})?\\s+(?:${WORD}).*$`, 'i');

// ---- times: 07:00, 7h00, 6h30, 22h, 9pm, "ten pm"
const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
export function timeIn(text) {
  const s = fold(text); let m = /(?<![\d/])([01]?\d|2[0-3])\s*(?:h|:|\u066b)\s*([0-5]\d)(?!\d)/.exec(s); if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  m = new RegExp(`(?<![\\d:])(\\d{1,2}|${Object.keys(NUMBER).join('|')})\\s*(am|pm)\\b`).exec(s); if (m) { const h = (NUMBER[m[1]] ?? +m[1]) % 12 + (m[2] === 'pm' ? 12 : 0); return h < 24 ? `${String(h).padStart(2, '0')}:00` : null; }
  m = /(?<![\d/])([01]?\d|2[0-3])\s*h(?![a-z\d])/.exec(s); return m ? `${m[1].padStart(2, '0')}:00` : null;
}

const GO = /\bdeparts?\b(?! (et|and) retour)|\bdeparture\b|\bleaving\b|(ال)?انطلاق|(ال)?اقلاع/; const BACK = /\bretour\b|\breturn\b|\bback\b|(ال)?عوده/;
const HEAD = { included: /(tarif|prix|price|forfait)?\s*(comprend|includes?|inclus|inclut)\b|يشمل/, excluded: /non (inclus|compris)|not included|n.est pas inclus|غير محتسب|لا يشمل/, bring: /(a|à) (prevoir|ramener|apporter)|what to bring|equipement|essential supplies|يجب (و ?)?ا?احضاره?|materiel (necessaire|obligatoire)/, program: /programme|program\b|itinerary|برنامج/, book: /(comment|how to|pour) (reserver|book)|reservations?\b|booking|registration|كيفيه الحجز|لحجز|inscriptions?\b/, notes: /important|notes?\b|مهم|what to be done|ما يجب التحلي|informations?|details?/ };
const headOf = (l) => { const s = fold(l); if (s.length > 70) return null; if (HEAD.excluded.test(s)) return 'excluded'; for (const k of ['included', 'bring', 'program', 'book', 'notes']) if (HEAD[k].test(s)) return k; return GO.test(s) || BACK.test(s) || /\b(tarif|prix|price)\b|السعر/.test(s) ? 'other' : null; };
// The lines under a heading, until the next heading. Written as the organiser wrote them.
function under(lines, key) {
  const out = []; let on = false; let gap = 0;
  for (const l of lines) {
    const h = headOf(l);
    if (h === key && !on) { if (key === 'excluded' && !/[:：]\s*$/.test(l) && fold(l).replace(HEAD.excluded, '').replace(/[^\p{L}]/gu, '').length > 3) { out.push(l); break; } on = true; const rest = /[:：]\s*(.{3,})$/.exec(l); if (rest && key !== 'included') out.push(rest[1]); continue; }
    if (!on) continue; if (!l) { gap += 1; if (out.length && gap > 1) break; continue; } gap = 0;
    if (h || out.length >= 12 || /^#/.test(l)) break; if (l.length <= 120) out.push(l);
  }
  return out;
}

const MONEY = /(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{3,7})(?:[.,]00)?\s*(da|dzd|dz|dinars?|دج|د\.ج|دينار)(?![a-z])/gi; const amount = (t) => Number(t.replace(/\D/g, ''));
function priceOf(lines) {
  const seen = [];
  lines.forEach((l, i) => { for (const m of l.matchAll(MONEY)) { const s = fold(l); const near = fold(`${lines[i - 1] ?? ''} ${l}`); const child = /enfant|child|kids|اطفال/.test(s); const extra = /\+\s*\d+\s*(da|dz)|option|location|louer|rent|supplement|قوارب|كراء|غير محتسب|acompte|avance|deposit|عربون/.test(s) && !/^السعر|^(tarif|prix|price)/.test(s);
    seen.push({ n: amount(m[1]), label: /tarif|prix|price|سعر|par personne|للشخص|per person/.test(near), from: /a partir de|starting (from|at)|des \d|ابتداء/.test(s), child, extra }); } });
  const main = seen.filter((x) => !x.child && !x.extra && x.n >= 100 && x.n <= 2000000); const best = main.filter((x) => x.label); const pick = best.length ? best : main; const uniq = [...new Set(pick.map((x) => x.n))];
  return { price: uniq.length ? uniq[0] : null, all: uniq, kinds: new Set(main.map((x) => x.n)).size, from: pick.some((x) => x.from), child: seen.find((x) => x.child)?.n ?? null };
}

const ACTS = [['snow', /\bneige\b|\bsnow\b|raquettes?|ثلج|ثلوج/], ['hike', /randonn|\bhik(e|ing)\b|\btrek|\brando\b|روندوني|المشي|رحله مشي|trail/], ['camp', /camping|bivouac|تخييم|مخيم/], ['kayak', /kayak|كاياك/], ['water', /aquatique|baignade|\bswimming\b|سباحه|cascades?|شلال/], ['beach', /plage|\bbeach\b|شاطئ|crique/], ['boat', /bateau|\bboats?\b|قارب|القوارب/], ['quad', /\bquads?\b|buggy|4x4/], ['camel', /dromadaire|chameau|camel|جمال/], ['culture', /sites? historiques?|ruines?|monuments?|musee|casbah|patrimoine|kasbah/], ['climb', /escalade|climbing|via ferrata/], ['paraglide', /parapente|paraglid/], ['bike', /\bvtt\b|velo|cycling|دراجات/], ['oasis', /oasis|palmeraie|dunes?\b|sahara|صحراء/]];
const level = (s) => (/tres facile|\bfacile\b|\beasy\b|debutant|beginner|سهل/.test(s) ? 'easy' : /moyen|moder|intermedi|medium|متوسط/.test(s) ? 'moderate' : /difficile|\bhard\b|sportif|extreme|صعب/.test(s) ? 'hard' : null);
// Natural spots organisers go to, beyond the towns in places.js. [as written, name, the area it is in]
const SPOTS = [['tala guilef', 'Tala Guilef', 'Djurdjura'], ['djurdjura', 'Djurdjura'], ['جرجره', 'Djurdjura'], ['chenoua', 'Chenoua', 'Tipaza'], ['شنوه', 'Chenoua', 'Tipaza'], ['gouraya', 'Gouraya'], ['yemma gouraya', 'Yemma Gouraya', 'Béjaïa'], ['cap carbon', 'Cap Carbon', 'Béjaïa'], ['tamda ouguelmim', 'Tamda Ouguelmim', 'Djurdjura'], ['lalla khedidja', 'Lalla Khedidja', 'Djurdjura'], ['aswel', 'Aswel', 'Djurdjura'], ['tamezguida', 'Tamezguida', 'Médéa'], ['mouzaia', 'Mouzaïa', 'Blida'], ['hammam melouane', 'Hammam Melouane', 'Blida'], ['atlas blideen', 'Atlas blidéen', 'Blida'], ['الاطلس البليدي', 'Atlas blidéen', 'Blida'], ['theniet el had', 'Theniet El Had', 'Tissemsilt'], ['babor', 'Babor'], ['taza', 'Taza', 'Jijel'], ['ziama mansouriah', 'Ziama Mansouriah', 'Jijel'], ['collo', 'Collo', 'Skikda'], ['oued bibi', 'Oued Bibi', 'Skikda'], ['واد بيبي', 'Oued Bibi', 'Skikda'], ['tizeghbane', 'Tizeghbane', 'Skikda'], ['boutribicha', 'Boutribicha', 'El Kala'], ['barbjani', 'Barbjani', 'Tlemcen'], ['beni add', 'Beni Add', 'Tlemcen'], ['el ourit', 'El Ourit', 'Tlemcen'], ['chelia', 'Chélia', 'Aurès'], ['aures', 'Aurès'], ['bou zegza', 'Bou Zegza', 'Boumerdès'], ['bouzegza', 'Bou Zegza', 'Boumerdès'], ['beni salah', 'Beni Salah'], ['lac noir', 'Lac Noir', 'Akfadou'], ['akfadou', 'Akfadou'], ['kefrida', 'Kefrida', 'Béjaïa'], ['agouni', null]].filter((x) => x[1]);
const spotIn = (t) => { const s = fold(t); return SPOTS.map((p) => [s.search(new RegExp(`(?<![a-z\\u0621-\\u064a])[بول]?${p[0]}(?![a-z])`)), p]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0] || b[1][0].length - a[1][0].length)[0]?.[1] ?? null; };
const titleCase = (t) => { const l = t.replace(/[^\p{L}]/gu, ''); return l.length > 4 && l === l.toUpperCase() && l !== l.toLowerCase() ? t.toLowerCase().replace(/(^|[\s'’(|–-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : t; };

const PAST = /\bbravo\b|felicitations?|merci (a|à) (tous|tout|nos)|quelques? photos?|retour en images?|\bnotre (aventure|sortie) .{0,40}(a ete|etait)|\bwas amazing\b|نشكرو?|كانت خرجه|خرجتنا/;
const CONTEST = /concours|gagne[zr]|tirage|توقع|واربح|اربح|giveaway/; const HOWTO = /pour toute demande d.information|merci de nous contacter/;
const JOIN = /reserv|inscri|places? (sont )?limit|tarif|prix\b|price|السعر|لحجز|الحجز|الاماكن|book/;
const NEWDATE = /nouvelle date|new date|reportee? (au|a)\b|decalee? (au|a)\b|تاريخ جديد/; const GREETING = /^(hee+y|salut|bonjour|hello|hi\b|coucou|السلام|les places sont)/;

function titleOf(lines) {
  const l = lines.find((x) => { const s = fold(x); return x.replace(/[^\p{L}]/gu, '').length >= 8 && !GREETING.test(s) && !/^(https?:|www\.|#)|^\S+\.(com|dz|net|org)\b/.test(s) && !new RegExp(`^(${DAYWORD}|\\d)`).test(s); }); if (!l) return null;
  let t = l.replace(BLURB, '').replace(/https?:\S+/g, '').replace(/#(\S+)/g, '$1').trim(); const words = t.split(/(?<=[.!?…])\s+|\s{2,}/); if (words[0].length >= 12) t = words[0];
  { const cut = t.normalize('NFC').search(WHEN_TAIL); if (cut >= 12) t = t.slice(0, cut); } t = t.replace(/[!?.…،,;:\s]+$/, ''); if (t.length > 110) { t = t.slice(0, 110); t = t.slice(0, t.lastIndexOf(' ')); }
  return titleCase(t.replace(/\s*[|•]\s*/g, ' | '));
}

export function readPost({ caption, url = null, postedAt = null, taken = null }, { now = Date.now() } = {}) {
  const lines = postLines(caption); const full = lines.filter(Boolean); const text = full.join('\n'); const s = fold(text); const today = ymd(now);
  const no = (kind, why) => ({ kind, why, item: null });
  if (s.replace(/#\S+/g, '').replace(/[^\p{L}]/gu, '').length < 12) return no('irrelevant', 'no_words');
  const dates = postDates(text, { postedAt, now }); const starts = dates.filter((d) => !d.isEnd); const money = priceOf(full);
  if (CONTEST.test(s)) return no('general', 'contest');
  const announces = starts.length && (money.price != null || (GO.test(s) && JOIN.test(s)) || (timeIn(text) && JOIN.test(s)) || (JOIN.test(s) && (/sortie|excursion|voyage|circuit|رحله/.test(s) || ACTS.some(([, r]) => r.test(s)))));
  if (!announces) { const status = statusIn(text); if (starts.length && ['cancelled', 'postponed'].includes(status) && /sortie|randonn|excursion|voyage|رحله|trip|hike/.test(s)) { /* an announcement about a trip already posted */ } else return no(PAST.test(s) || HOWTO.test(s) || JOIN.test(s) || ACTS.some(([, r]) => r.test(s)) ? 'general' : 'irrelevant', HOWTO.test(s) ? 'how_to_book' : PAST.test(s) ? 'after_the_trip' : starts.length ? 'no_offer' : 'no_date'); }
  if (PAST.test(s) && money.price == null) return no('general', 'after_the_trip');

  // when: the departure line decides, then a range, then the only date there is
  const problems = []; const notes = []; const at = (l) => postDates(l, { postedAt, now }).filter((d) => !d.isEnd);
  const goLine = full.findIndex((l) => GO.test(fold(l)) && at(l).length && !BACK.test(fold(l).replace(/aller\W*retour/g, ''))); let backLine = full.findIndex((l) => BACK.test(fold(l)) && at(l).length); if (backLine < 0) { const i = full.findIndex((l) => BACK.test(fold(l)) && l.length < 24); if (i >= 0 && full[i + 1] && at(full[i + 1]).length) backLine = i + 1; }
  const range = starts.find((d) => d.end); const byGo = goLine >= 0 ? at(full[goLine])[0] : null; const byBack = backLine >= 0 ? at(full[backLine]).at(-1) : null;
  const distinct = [...new Set(starts.map((d) => d.date))]; const first = range ?? byGo ?? starts[0]; const start = first.date; let end = range?.end ?? (byBack && byBack.date > start ? byBack.date : null);
  const rest = distinct.filter((d) => d !== start && d !== end && !(end && d > start && d < end));
  if (rest.length) { const prices = money.all.length; if (rest.length >= 2 || prices >= 2) return no('several', `${rest.length + 1}_dates`); problems.push(range || byGo ? 'date_conflict' : 'two_dates'); }
  if (money.all.length > 2 || money.kinds > 3) return no('several', `${Math.max(money.all.length, money.kinds)}_prices`); if (money.all.length === 2) problems.push('two_prices');
  if (dates.some((d) => d.wrong)) problems.push('weekday_mismatch');
  if (!dates.some((d) => d.given)) { if (first.far) problems.push('year_unstated'); else if (first.weekday && !first.wrong) notes.push('year_from_post'); else problems.push('year_unstated'); }
  if (!end) { const n = /(\d{1,2})\s*(?:jours?|days?|ايام)\b/.exec(s); if (n && +n[1] > 1 && +n[1] < 20) problems.push('return_unstated'); }
  if ((end ?? start) < today) notes.push('over');

  const idx = (re, not) => full.findIndex((l) => re.test(fold(l)) && !(not && not.test(fold(l).replace(/aller\W*retour/g, ''))));
  // "Départ : 07:00", or a heading "Départ" with the time on one of the next two lines
  const timeAt = (re, not, other) => { for (let i = 0; i < full.length; i += 1) { const l = fold(full[i]); if (!re.test(l) || (not && not.test(l.replace(/aller\W*retour/g, '')))) continue; if (/rendez-vous|rassemblement|gathering|التجمع/.test(l)) continue; for (let k = 0; k <= 2 && i + k < full.length; k += 1) { if (k && other.test(fold(full[i + k]))) break; const t = timeIn(full[i + k]); if (t) return t; } } return null; };
  let depart = timeAt(GO, BACK, BACK); let back = timeAt(BACK, null, GO);
  const both = full.find((l) => GO.test(fold(l)) && BACK.test(fold(l)) && [...fold(l).matchAll(/\d{1,2}\s*[:h]\s*\d\d/g)].length === 2); if (both) { const t = [...fold(both).matchAll(/(\d{1,2})\s*[:h]\s*(\d\d)/g)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`); depart = t[0]; back = t[1]; }
  const from = /(?:point|lieu|place|starting point|meeting point|point of departure)\s*(?:de|du)?\s*(?:depart|rendez-vous|rassemblement|rencontre)?|rendez-vous|مكان (ال)?انطلاق|نقطه|من ساحه|من مدينه/;
  let departPlace = null; { const i = idx(from); if (i >= 0) { const m = /[:：]\s*(.{3,})$/.exec(full[i]); const inline = /(?:rendez-vous (?:au|à|a)|من)\s+(.{3,})$/i.exec(full[i]); departPlace = (m?.[1] ?? inline?.[1] ?? (full[i + 1] && !headOf(full[i + 1]) ? full[i + 1] : null))?.replace(PICTO, '').trim().slice(0, 120) ?? null; } }
  if (!departPlace) { const l = full.find((x) => GO.test(fold(x)) && !BACK.test(fold(x)) && /[:(]|\bde\b|\bdepuis\b|\bfrom\b/.test(fold(x)) && (placeIn(x) || /alger|1er mai/i.test(x))); const m = l && (/(?:d[ée]part|departure)\s*(?::|de|d'|depuis|from)\s*(.{3,80})$/i.exec(l) ?? /\(([^)]{3,60})\)/.exec(l)); const v = m?.[1]?.replace(/\b\d{1,2}\s*[:hH]\s*\d{0,2}\b/, '').replace(/^[\s,–—:-]+|[\s,–—:-]+$/g, '') ?? null; if (v && v.length > 2 && !at(v).length) departPlace = v; }
  const km = (() => { for (const l of full) { const m = /(?<![\d.,/])(\d{1,3}(?:[.,]\d)?)\s*(?:km|kms|كلم|كم)(?!\s*\/?\s*h)(?![a-z])/.exec(fold(l)); if (m) return { n: Number(m[1].replace(',', '.')), back: /aller\W*(et\W*)?retour|a\/r|return|round trip|ذهاب/.test(fold(l)) }; } return null; })();
  const kms = [...new Set([...s.matchAll(/(?<![\d.,/])(\d{1,3}(?:[.,]\d)?)\s*(?:km|kms|كلم|كم)(?!\s*\/?\s*h)(?![a-z])/g)].map((m) => m[1]))]; if (kms.length > 1) notes.push('several_distances');
  const hard = full.find((l) => /difficult|niveau|\blevel\b|مستوى|صعوبه/.test(fold(l))) ?? full.find((l) => /(?:مسار|parcours)\s*\d{1,2}\/10/.test(fold(l))); const scale = hard && /(\d{1,2})\s*\/\s*(10|5)/.exec(hard);
  const circuit = full.map((l) => /(?:circuit|terrain|parcours|sentier)\s*[:：]\s*(.{3,80})$/i.exec(l)?.[1]).find(Boolean) ?? null;
  const phones = [...new Set([...s.matchAll(/(?:\+?213|0)[\s.-]*([5-7])((?:[\s.-]*\d){8})(?!\d)/g)].map((m) => `0${m[1]}${m[2].replace(/\D/g, '')}`))].slice(0, 3);
  const link = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|dz|net|org|fr|io|gle|me)(?:\/\S*)?)/i.exec(text.replace(/\S+@\S+/g, ''))?.[0] ?? null; const site = link && !/instagram|facebook|fb\.com|tiktok/i.test(link) ? (/^https?:/i.test(link) ? link : `https://${link}`) : null;
  const how = [/message prive|private message|\ben? ?dm\b|\bmp\b|\bdm\b|inbox|messagerie|رساله|لصفحتنا/.test(s) && 'message', /whats ?app|واتساب/.test(s) && 'whatsapp', phones.length && 'phone', site && 'site'].filter(Boolean);
  const cap = /(\d{1,3})\s*(?:places?|seats?|مقعد|مكان)\b(?!\s*(?:de|du))/.exec(s); const bus = /transport|\bbus\b|حافله|النقل|التنقل/.test(s);
  const title = titleOf(full) ?? 'Sans titre'; const spot = spotIn(title) ?? spotIn(text); const area = spot?.[2] ?? null; const departTown = departPlace ? placeIn(departPlace) : null; const inTitle = placeIn(title);
  const label = full.map((l) => /^(?:destination|lieu|الوجهه)\s*[:：]\s*(.{3,60})$/i.exec(l)?.[1]).find(Boolean) ?? null;
  const destination = spot?.[1] ?? (label && (placeIn(label) ?? label)) ?? (inTitle && inTitle !== departTown ? inTitle : null); if (!destination) problems.push('destination_unclear');
  const abroad = abroadIn(`${title} ${label ?? ''}`); let status = statusIn(text.replace(/aucune? (reservation )?annul\S*|en cas d.annulation[^\n]*|annulation[^\n]*/gi, '')); if (status === 'postponed' && NEWDATE.test(s)) status = 'scheduled'; // moved, and it says to when
  if (money.price == null && status === 'scheduled') problems.push('price_unstated'); if (!depart && !(end && end > start)) notes.push('no_time');
  const trip = clean({ departure_place: departPlace, departure_time: depart, return_time: back, return_place: /retour .{0,20}(sur|a|à) alger|return to algiers/i.test(fold(text)) ? 'Alger' : null, transport: bus ? 'bus' : null, distance_km: km?.n ?? null, distance_both_ways: km ? km.back || null : null, difficulty: hard ? level(fold(hard)) ?? (scale ? (+scale[1] / +scale[2] <= 0.35 ? 'easy' : +scale[1] / +scale[2] <= 0.65 ? 'moderate' : 'hard') : null) : null, difficulty_said: scale ? `${scale[1]}/${scale[2]}` : null, circuit, activities: ACTS.filter(([, r]) => r.test(s)).map(([k]) => k), included: under(lines, 'included'), excluded: under(lines, 'excluded'), bring: under(lines, 'bring'), price_basis: /par personne|per person|للشخص|\/ ?pers/.test(s) ? 'person' : null, child_price: money.child, booking: how, booking_url: site, phones, capacity: cap ? +cap[1] : null, area });
  const item = {
    source_url: url, title, description: null, category: 'tourism', start_date: start, end_date: end && end !== start ? end : null, start_time: depart, end_time: end && end !== start ? null : back, city: null, destination: english(destination), place: null, address: null,
    price: money.price, currency: money.price != null ? 'DZD' : null, from_price: money.from, event_status: status, evidence: 'post', audience: abroad ? 'abroad' : null, notes, problems, trip, posted_at: postedAt, host_name: null, other_dates: [], corrections: [], parts: [],
    quotes: clean({ date: full.find((l) => at(l).length) ?? null, price: full.find((l, i) => [...l.matchAll(MONEY)].some((m) => amount(m[1]) === money.price) && i >= 0) ?? null, departure: goLine >= 0 ? full[goLine] : null }), read_at: taken ?? new Date(now).toISOString(), words: String(caption ?? '').replace(INVISIBLE, '').trim().slice(0, 4000),
  };
  return { kind: 'excursion', why: null, item: { ...item, extracted: clean({ title, start_date: start, end_date: item.end_date, start_time: depart, price: item.price, destination: item.destination, event_status: status, distance_km: trip.distance_km }) } };
}
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)));

// ---- the same trip again? One organiser posts a trip three times, then a price change.
const STOP = /^(randonn\w*|excursion|sortie|voyage|bivouac|camping|trip|hike|hiking|aventure|organisee?|weekend|week|avec|pour|dans|vers|entre|from|with|رحله|منظمه|نحو|روندوني|تخييم|الجمعه|السبت|جديد|مسار)$/;
const terms = (t) => new Set(fold(t).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((w) => w.length > 3 && !STOP.test(w) && !/^\d+$/.test(w) && !new RegExp(`^(${WORD}|${DAYWORD})$`).test(w)));
const alike = (a, b) => { const A = terms(a); const B = terms(b); if (!A.size || !B.size) return false; let n = 0; for (const w of A) if (B.has(w)) n += 1; return n / Math.min(A.size, B.size) >= 0.6; };
export const sameTrip = (a, b) => (a.destination && b.destination ? fold(a.destination) === fold(b.destination) : alike(`${a.title} ${a.destination ?? ''}`, `${b.title} ${b.destination ?? ''}`));
const FACTS = ['end_date', 'start_time', 'price', 'event_status'];
// known: this organiser's earlier finds, newest first ({ source_url, start_date, state, event_id, ... })
export function comparePost(x, known) {
  const mine = known.filter((k) => k.source_url !== x.source_url && k.state !== 'rejected' && sameTrip(k, x)); const live = (k) => (k.event_id ? 'updated' : 'new');
  const same = mine.find((k) => k.start_date === x.start_date);
  if (same) { const changed = FACTS.filter((f) => x[f] != null && String(x[f]) !== String(same[f] ?? '') && !(f === 'price' && Number(x[f]) === Number(same[f])) && !(f === 'event_status' && x[f] === 'scheduled')); return changed.length ? { verdict: live(same), event_id: same.event_id ?? null, note: `changed:${changed.join('+')}`, of: same.source_url } : { verdict: 'duplicate', event_id: same.event_id ?? null, note: 'posted_again', of: same.source_url }; }
  // another date: a move only when the post says so, else it is simply the next departure
  const said = /report|decal|nouvelle date|new date|postponed|تاجيل|موجل|تاريخ جديد/.test(fold(x.words ?? '')); const old = said && mine.filter((k) => Math.abs(Date.parse(k.start_date) - Date.parse(x.start_date)) <= 45 * DAY_MS)[0];
  if (old) return { verdict: live(old), event_id: old.event_id ?? null, note: `moved_from:${old.start_date}`, of: old.source_url };
  return { verdict: 'new', event_id: null, note: null, of: null };
}
