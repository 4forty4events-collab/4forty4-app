// Decisions about the discovery leftovers: same place or two, real point or not, which wilaya.
// Pure: every function gets plain rows and returns { class, reason, confidence }.
import { fold } from './inclusion.mjs';

// Open Location Code ("plus code"), the way Google writes a position in an address: "Q335+GFP".
const A = '23456789CFGHJMPQRVWX';
export function plusCode(lat, lng) { // the 8 characters a short code keeps, plus the refinement
  let la = Math.floor((lat + 90) * 8000 * 5 + 1e-6); let ln = Math.floor((lng + 180) * 8000 * 4 + 1e-6);
  let extra = A[(la % 5) * 4 + (ln % 4)]; la = Math.floor(la / 5); ln = Math.floor(ln / 4); let code = '';
  for (let i = 0; i < 5; i += 1) { code = A[la % 20] + A[ln % 20] + code; la = Math.floor(la / 20); ln = Math.floor(ln / 20); }
  return { full: `${code.slice(0, 8)}+${code.slice(8)}${extra}`, short: `${code.slice(4, 8)}+${code.slice(8)}`, extra };
}
export const codeIn = (address) => /\b([2-9CFGHJMPQRVWX]{4})\+([2-9CFGHJMPQRVWX]{2})[2-9CFGHJMPQRVWX]?\b/.exec(String(address ?? ''))?.slice(1, 3).join('+') ?? null;
// How far (metres) a point is from the spot its address's plus code names. null: no code. A short
// code means "the cell with these 8 characters nearest to here", so the point itself anchors it.
export function codeDistance(address, lat, lng) {
  const c = codeIn(address); if (!c) return null; const v = (ch) => A.indexOf(ch); const s = c.replace('+', '');
  const la = v(s[0]) / 20 + v(s[2]) / 400 + v(s[4]) / 8000 + 1 / 16000; const ln = v(s[1]) / 20 + v(s[3]) / 400 + v(s[5]) / 8000 + 1 / 16000;
  const near = (x, frac) => { const b = Math.floor(x) + frac; return [b - 1, b, b + 1].sort((p, q) => Math.abs(p - x) - Math.abs(q - x))[0]; };
  const k = 111195; return Math.hypot((near(lat, la) - lat) * k, (near(lng, ln) - lng) * k * Math.cos((lat * Math.PI) / 180));
}

const words = (n) => fold(n).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const TYPE = /^(le|la|les|the|de|du|des|d|l|el|al|restaurant|resto|cafe|cafeteria|coffee|hotel|plage|beach|parc|park|jardin|agence|voyages?|pizzeria|pizza|fast|food|salle|sport|gym|fitness|boulangerie|patisserie|marche|mosquee|musee|centre|center|commercial|station|place|square|villa|residence|club|complexe|stade|cite|alger|algiers|algerie|مطعم|مقهى|كافيه|فندق|شاطئ|حديقه|مسجد)$/;
const PLACES = /^(audin|sidi yahia|ben aknoun|bab ezzouar|hydra|kouba|hamiz|cheraga|draria|birkhadem|zeralda|rouiba|reghaia|triolet|ruisseau|belouizdad|hussein dey|dely ibrahim|ain benian|staoueli|bab el oued|martyrs?|martyrs reghaia|رويبه)$/;
const core = (n) => words(n).split(' ').filter((w) => !TYPE.test(w)).join(' ');
const grams = (s) => { const t = ` ${s} `; const o = new Map(); for (let i = 0; i < t.length - 1; i += 1) o.set(t.slice(i, i + 2), (o.get(t.slice(i, i + 2)) ?? 0) + 1); return o; };
export function alike(a, b) { const x = grams(a); const y = grams(b); let n = 0; for (const [k, v] of x) n += Math.min(v, y.get(k) ?? 0); return (2 * n) / (a.length + b.length + 2); }

// Two listings: { name, kind, phone, lat, lng }. kind = our broad kind; distance in metres.
export function samePlace(a, b, metres) {
  const A1 = words(a.name).replace(/ /g, ''); const B1 = words(b.name).replace(/ /g, ''); const full = A1 === B1 || (A1.length > 5 && alike(A1, B1) >= 0.93);
  const ca = core(a.name); const cb = core(b.name); const phone = !!a.phone && a.phone === b.phone; const kind = a.kind === b.kind; const shared = ca && ca === cb;
  const say = (cls, reason, confidence) => ({ class: cls, reason, confidence });
  if (full && metres <= 150) return say('same', `the same full name ${Math.round(metres)} m apart${phone ? ', same phone' : ''}`, phone || metres <= 60 ? 0.95 : 0.85);
  if (full && metres > 150) return say(phone && metres < 1000 ? 'person' : 'distinct', phone ? 'same name and phone, positions far apart: moved, or a second branch' : `the same name ${Math.round(metres)} m apart: another branch or a coincidence`, 0.7);
  if (phone && shared) return kind ? say('same', 'the same phone and the same own name', 0.9) : say('person', 'the same owner; one business or two under one name?', 0.6);
  if (phone) return say('distinct', 'only the phone is shared: two businesses of one owner, or a switchboard', 0.8);
  if (!ca || !cb || PLACES.test(ca) || PLACES.test(cb)) return say('distinct', 'what they share is a type of place or a neighbourhood, not a name', 0.8);
  if (shared && kind && metres <= 60) return say('same', `the same own name and kind, ${Math.round(metres)} m apart`, 0.85);
  if (shared && !kind) return say('distinct', `the same name on two kinds of place (${a.kind}, ${b.kind}): neighbours or a sister business`, 0.75);
  if (kind && metres <= 25 && alike(ca, cb) >= 0.7) return say('person', 'nearly the same name on the same spot', 0.5);
  return say('distinct', 'different own names', alike(ca, cb) >= 0.8 ? 0.65 : 0.85);
}

// The wilaya a point is in, from its boundary when we hold one, else from its address.
export const TOWN_WILAYA = [['boumerdes', /boudouaou|boumerdes|ouled moussa|khemis el khechna|corso|thenia|dellys|bordj menaiel|hammedi|ouled hedadj|kherrouba|larbatache|tidjelabine|zemmouri/], ['tipaza', /tipaza|douaouda|bou ismail|kolea|fouka|hadjout|cherchell|khemisti|bouharoun|chaiba|attatba|gouraya/], ['blida', /blida|boufarik|meftah|beni khelil|beni mered|larbaa|bougara|mouzaia|chrea|ouled yaich|soumaa|guerrouaou|bouinan|chebli|beni tamou|oued el alleug|bouarfa|el affroun/]];
export const wilayaByTown = (address) => TOWN_WILAYA.find(([, re]) => re.test(fold(address)))?.[0] ?? null;
