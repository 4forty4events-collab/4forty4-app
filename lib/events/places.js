// Where in Algeria a text says something is. Pure. Never falls back to a guess: null when the
// text names no known place.
import { fold } from './listing.js';

// The 58 wilayas by number: an Algerian postcode starts with it, so "31000" settles Oran.
const WILAYAS = ['Adrar', 'Chlef', 'Laghouat', 'Oum El Bouaghi', 'Batna', 'Béjaïa', 'Biskra', 'Béchar', 'Blida', 'Bouira', 'Tamanrasset', 'Tébessa', 'Tlemcen', 'Tiaret', 'Tizi Ouzou', 'Alger', 'Djelfa', 'Jijel', 'Sétif', 'Saïda', 'Skikda', 'Sidi Bel Abbès', 'Annaba', 'Guelma', 'Constantine', 'Médéa', 'Mostaganem', "M'Sila", 'Mascara', 'Ouargla', 'Oran', 'El Bayadh', 'Illizi', 'Bordj Bou Arréridj', 'Boumerdès', 'El Tarf', 'Tindouf', 'Tissemsilt', 'El Oued', 'Khenchela', 'Souk Ahras', 'Tipaza', 'Mila', 'Aïn Defla', 'Naâma', 'Aïn Témouchent', 'Ghardaïa', 'Relizane', 'Timimoun', 'Bordj Badji Mokhtar', 'Ouled Djellal', 'Béni Abbès', 'In Salah', 'In Guezzam', 'Touggourt', 'Djanet', "El M'Ghair", 'El Meniaa'];
const TOWNS = ['Taghit', 'Assekrem', 'Oued Souf', 'Bou Saâda', 'Boussaâda', 'Cherchell', 'Chréa', 'Tikjda', 'Yakouren', 'Djemila', 'Timgad', 'El Kala', 'Ténès', 'Zelfana', 'Tassili', 'Hoggar', 'Algiers', 'Akbou', 'El Eulma', 'Tigzirt', 'Azeffoun', 'Kenadsa', 'Sefar', 'Ihrir', 'Ihriri', 'Ghoufi', 'Tadrart', 'Beni Isguen', 'Hassi Messaoud'];
const ARABIC = { 'الجزائر العاصمة': 'Alger', 'وهران': 'Oran', 'قسنطينة': 'Constantine', 'عنابة': 'Annaba', 'سطيف': 'Sétif', 'باتنة': 'Batna', 'تلمسان': 'Tlemcen', 'بجاية': 'Béjaïa', 'مستغانم': 'Mostaganem', 'البليدة': 'Blida', 'تيزي وزو': 'Tizi Ouzou', 'ورقلة': 'Ouargla', 'غرداية': 'Ghardaïa', 'بسكرة': 'Biskra', 'بشار': 'Béchar', 'جانت': 'Djanet', 'تاغيت': 'Taghit', 'تيميمون': 'Timimoun', 'تمنراست': 'Tamanrasset', 'سكيكدة': 'Skikda', 'جيجل': 'Jijel', 'الوادي': 'El Oued', 'تيبازة': 'Tipaza', 'بومرداس': 'Boumerdès', 'سوق أهراس': 'Souk Ahras', 'إن قزام': 'In Guezzam', 'سيدي بلعباس': 'Sidi Bel Abbès', 'قالمة': 'Guelma', 'تبسة': 'Tébessa', 'الأغواط': 'Laghouat' };
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SPELL = (p) => esc(fold(p)).replace(/['’\s-]+/g, "['’\\s-]*");
const KNOWN = [...[...WILAYAS, ...TOWNS].map((p) => [new RegExp(`(?<![a-z])${SPELL(p)}(?![a-z])`, 'g'), p]), ...Object.entries(ARABIC).map(([k, p]) => [new RegExp(`(?<![\\u0621-\\u064a])[بول]?${esc(fold(k))}(?![\\u0621-\\u064a])`, 'g'), p])];
// "rue de Constantine" and "route d'Oran" are streets, wherever they are
const STREET = /(rue|avenue|av\.?|route|boulevard|bd\.?|place|cite)\s+(de\s+l['’]|de\s+la\s+|de\s+|d['’]|des\s+|du\s+)?$/;

function hits(text) {
  const s = fold(text); const out = [];
  for (const [re, p] of KNOWN) for (const m of s.matchAll(re)) if (!STREET.test(s.slice(Math.max(0, m.index - 24), m.index))) out.push([m.index, p, m[0].length]);
  return out.sort((a, b) => a[0] - b[0] || b[2] - a[2]);
}
// "El9ante comedy club, Oran": a short line that ends in a town it names. The hall is before it.
export function hallAndTown(line) {
  const m = /^(.{4,80}?),\s*([^,]{3,30})$/.exec(String(line).trim()); if (!m || /[.!?:]\s/.test(m[1])) return null;
  const h = hits(m[2]); return h.length && h[0][2] >= fold(m[2]).trim().length - 1 ? { venue: m[1].trim(), near: String(line).trim() } : null;
}
export const placeIn = (text) => hits(text)[0]?.[1] ?? null; // a title names its place first

// A postal address: the postcode decides, else the last town named.
export function townOf(address) {
  const code = /(?<!\d)(\d{2})\d{3}(?!\d)/.exec(String(address ?? ''));
  const byCode = code && WILAYAS[Number(code[1]) - 1]; if (byCode) return byCode;
  return hits(address).at(-1)?.[1] ?? null;
}
export const english = (p) => (p === 'Alger' ? 'Algiers' : p ?? null);

const ABROAD_AR = /جنوب افريقيا|اسطنبول|إسطنبول|تركيا|تونس|سوسه|القاهره|شرم الشيخ|اذربيجان|الدوحه|طرابزون|دبي|ماليزيا|سمرقند|اوزبكستان|مصر|المغرب|الحرم|مكه|المدينه المنوره/;
const ABROAD = /(?<![a-z])(tunisie|tunisia|tozeur|djerba|hammamet|sousse|monastir|france|paris|turquie|turkey|istanbul|egypte|egypt|le caire|hurghada|charm el|sharm|maroc|morocco|dubai|doha|qatar|malaisie|malaysia|kuala|thailande|maldives|zanzibar|italie|espagne|bali|moscou|azerbaidjan|baku|montreal|canada|quebec|marseille|lyon|londres|london|bruxelles|madrid|barcelon[ae]|berlin|geneve|jordanie|georgie|tunis|mauritanie|libye)(?![a-z])/;
export const abroadIn = (text) => ABROAD.exec(fold(text))?.[1] ?? ABROAD_AR.exec(fold(text))?.[0] ?? null;
