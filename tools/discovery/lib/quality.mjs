import { metres, inGeometry, distanceToBoundary } from './geo.mjs';
import { nameSimilarity, phoneKey, domainKey } from './normalize.mjs';
import { groupOf } from './categories.mjs';

// Grid index for nearby lookups (about 220 m buckets).
export class GeoIndex {
  constructor(items, key = (x) => x) { this.k = key; this.cells = new Map(); for (const it of items) this.add(it); }
  static cell(lat, lng) { return `${Math.floor(lat * 500)}:${Math.floor(lng * 500)}`; }
  add(it) { const p = this.k(it); if (p?.lat == null || p?.lng == null) return; const c = GeoIndex.cell(p.lat, p.lng); (this.cells.get(c) ?? this.cells.set(c, []).get(c)).push(it); }
  near(p, radiusM) {
    // buckets are ~222 m tall and ~178 m wide at this latitude
    const span = Math.ceil(radiusM / 170); const ci = Math.floor(p.lat * 500); const cj = Math.floor(p.lng * 500); const out = [];
    for (let i = ci - span; i <= ci + span; i++) for (let j = cj - span; j <= cj + span; j++) {
      for (const it of this.cells.get(`${i}:${j}`) ?? []) { const q = this.k(it); const d = metres(p, q); if (d <= radiusM) out.push([it, d]); }
    }
    return out.sort((a, b) => a[1] - b[1]);
  }
}

// Coordinate validation. Returns { flag, note }.
//   missing          no coordinates
//   search_centre    sits on the centre of a search that returned it: Google's placeholder for
//                    a listing without a precise location. Never shown as a located place.
//   outside_region   clearly outside the province (beyond the simplified boundary's tolerance)
//   shared_point     4+ different listings on exactly the same point (warning: often a
//                    building, sometimes a placeholder)
//   ok
//   placeholder_point  3+ unrelated listings on exactly one point, 2+ of them with no street
//                    address (only a plus code): Google's stand-in for "somewhere in Alger".
//                    Seen at 36.753848,3.058715 with 15 listings. Never shown as located.
// Flags whose coordinates are a genuine location (the only ones ever shown on a map).
export const LOCATED = new Set(['ok', 'shared_point', 'boundary_edge']);
export const PLUS_ONLY = /^[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{2,3}\b/;
// Commune named in an address (for listings whose pin is a placeholder). geoBoundaries ADM3
// spells some communes differently and has no Alger Centre, hence the aliases.
const COMMUNE_ALIASES = {
  'alger centre': 'Alger Centre', 'alger-centre': 'Alger Centre', 'الجزائر الوسطى': 'Alger Centre',
  'bab el oued': 'Bab Al Wadi', 'باب الوادي': 'Bab Al Wadi', 'bordj el kiffan': 'Burj Al Kifan', 'bordj el kifan': 'Burj Al Kifan', 'برج الكيفان': 'Burj Al Kifan',
  'mohammadia': 'Al Muhammadiyya', 'mohamadia': 'Al Muhammadiyya', 'المحمدية': 'Al Muhammadiyya', 'bologhine': 'Bulughin', 'بولوغين': 'Bulughin',
  'gue de constantine': 'Djasr Kasentina', 'جسر قسنطينة': 'Djasr Kasentina', 'dar el beida': 'Dar El Beïda', 'الدار البيضاء': 'Dar El Beïda',
  'dely brahim': 'Dély Brahim', 'دالي ابراهيم': 'Dély Brahim', 'les eucalyptus': 'Eucalyptus', 'mohamed belouizdad': 'Belouizdad', 'belcourt': 'Belouizdad',
  'القبة': 'Kouba', 'القصبة': 'Casbah', 'حسين داي': 'Hussein Dey', 'الحراش': 'El Harrach', 'باب الزوار': 'Bab Ezzouar', 'الأبيار': 'El Biar', 'حيدرة': 'Hydra',
  'بئر مراد رايس': 'Bir Mourad Rais', 'بئر خادم': 'Birkhadem', 'الشراقة': 'Cheraga', 'بن عكنون': 'Ben Aknoun', 'سيدي امحمد': "Sidi M'Hamed", 'المرادية': 'El Mouradia',
  'زرالدة': 'Zeralda', 'اسطاوالي': 'Staoueli', 'الرويبة': 'Rouiba', 'رغاية': 'Reghaia', 'براقي': 'Baraki', 'الدويرة': 'Douera', 'درارية': 'Draria', 'بوزريعة': 'Bouzareah',
};
const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`]/g, "'");
export function communeFromAddress(address, communeNames) {
  if (!address) return null; const a = fold(address);
  for (const [k, v] of Object.entries(COMMUNE_ALIASES)) if (a.includes(fold(k))) return v;
  // longest names first so "Bir Mourad Rais" wins over shorter overlaps
  for (const n of [...communeNames].sort((x, y) => y.length - x.length)) if (a.includes(fold(n))) return n;
  return null;
}

// search_centre: Google returned the point we searched from (it does this for listings it cannot
// place). With thousands of split circles, 15 m catches real places too, so: < 2 m always, or
// < 15 m when the address is only a plus code.
// boundary_edge: up to 5 km outside the province outline AND the address names a commune of the
// province (or the province itself): the coastline in the boundary data is simplified (the
// reclaimed Sablettes seafront lies outside it). Located, but listed for review. A place 0.5-5 km
// outside whose address names somewhere else (Boudouaou, Kolea, Boufarik...) is in the
// neighbouring province: outside_region.
export const NAMES_PROVINCE = /\b(alger|algiers)\b|الجزائر العاصمة|ولاية الجزائر/;
export function validateCoords(p, { geometry, centres, sharedCount, sharedPlusOnly = 0, communeNames = null, provinceName = null }) {
  if (p.lat == null || p.lng == null) return { flag: 'missing', note: 'no coordinates' };
  const near = centres.map((c) => metres(p, c)).sort((a, b) => a - b)[0];
  if (near != null && (near < 2 || (near < 15 && PLUS_ONLY.test(p.address ?? '')))) return { flag: 'search_centre', note: `${near.toFixed(1)} m from a search centre; address "${(p.address ?? '').slice(0, 40)}"` };
  if (sharedCount >= 3 && sharedPlusOnly >= 2) return { flag: 'placeholder_point', note: `${sharedCount} listings on this exact point, ${sharedPlusOnly} without a street address` };
  if (geometry && !inGeometry(p, geometry)) {
    const d = distanceToBoundary(p, geometry);
    if (d > 5000) return { flag: 'outside_region', note: `${Math.round(d)} m outside the boundary` };
    if (d > 500) {
      const named = communeNames ? communeFromAddress(p.address, communeNames) ?? ((provinceName ? fold(p.address ?? '').includes(fold(provinceName)) : NAMES_PROVINCE.test(fold(p.address ?? ''))) ? 'province' : null) : 'unchecked';
      if (!named) return { flag: 'outside_region', note: `${Math.round(d)} m outside the boundary; address names no commune of the province ("${(p.address ?? '').slice(0, 40)}")` };
      return { flag: 'boundary_edge', note: `${Math.round(d)} m outside the boundary outline (coast or edge), address names ${named}; check` };
    }
  }
  if (sharedCount >= 4) return { flag: 'shared_point', note: `${sharedCount} listings on this exact point` };
  return { flag: 'ok', note: null };
}

// Best catalogue match for a discovered place. Thresholds are deliberately strict for
// 'duplicate'; 'possible' goes to review, never auto-merged.
export function matchOne(p, index, byGpid, byPhone) {
  if (byGpid.has(p.place_id)) return { venue: byGpid.get(p.place_id), method: 'google_place_id', score: 1, d: 0 };
  const located = LOCATED.has(p.coord_flag);
  const pg = groupOf(p.category);
  // name-only matches need compatible kinds; an unclassified place ('other') against a known
  // catalogue kind counts as different, so it goes to review instead of merging
  const clash = (v) => { const vg = groupOf(v.category, { purday: true }); return !!(pg && vg && vg !== pg); };
  // A shared phone is strong only with some name agreement: hotels, malls and chains share
  // switchboards with the restaurants and shops inside them.
  const ph = p.phone_key;
  let phoneHit = null;
  if (ph && byPhone.has(ph)) {
    for (const v of byPhone.get(ph)) {
      const d = located && v.lat != null ? metres(p, v) : null;
      if (d != null && d > 1500) continue;
      const s = nameSimilarity(p.name, v.name);
      const score = s >= 0.6 && !clash(v) ? 0.95 : 0.75;
      if (!phoneHit || score > phoneHit.score) phoneHit = { venue: v, method: `phone (name ${s.toFixed(2)})`, score, d };
    }
    if (phoneHit?.score >= 0.95) return phoneHit;
  }
  if (!located) return phoneHit;
  let best = phoneHit;
  for (const [v, d] of index.near(p, 250)) {
    const s = nameSimilarity(p.name, v.name);
    let score = 0;
    if (s >= 0.95 && d < 250) score = 0.9;
    else if (s >= 0.88 && d < 150) score = 0.88;
    else if (s >= 0.8 && d < 60) score = 0.8;
    else if (s >= 0.7 && d < 25) score = 0.72;
    if (score >= 0.85 && clash(v)) score = 0.74; // different kind of place: review, never auto
    if (score && (!best || score > best.score || (score === best.score && d < best.d))) best = { venue: v, method: `name ${s.toFixed(2)} @${Math.round(d)}m${clash(v) ? ' kind-differs' : ''}`, score, d };
  }
  return best;
}

export function verdictOf(m) {
  if (!m) return 'new';
  if (m.score >= 0.85) return 'duplicate';
  if (m.score >= 0.7) return 'possible';
  return 'new';
}

// Two different Google listings that are probably the same business.
export function internalDupes(places) {
  const idx = new GeoIndex(places.filter((p) => p.coord_flag === 'ok'));
  const out = [];
  for (const p of places) {
    if (p.coord_flag !== 'ok') continue;
    for (const [q, d] of idx.near(p, 60)) {
      if (q.place_id <= p.place_id) continue;
      const s = nameSimilarity(p.name, q.name);
      const samePhone = p.phone_key && p.phone_key === q.phone_key;
      const sameDomain = domainKey(p.website) && domainKey(p.website) === domainKey(q.website);
      if ((s >= 0.92 && d < 60) || ((samePhone || sameDomain) && s >= 0.6)) out.push({ a: p.place_id, b: q.place_id, score: s, method: samePhone ? 'phone+name' : sameDomain ? 'domain+name' : `name@${Math.round(d)}m` });
    }
  }
  return out;
}

export { phoneKey };
