// Radar's pure model: turns raw scan results (our catalog via radar_scan, plus the
// OpenStreetMap supplement) into what the screen shows. No React Native imports, so the
// rules are unit-tested in Node (scripts/radar.test.mjs).
//
// The Design Bible rule applies to every line here: nothing shown is invented. Each
// result carries where it came from and how old that information is; when we can't
// tell (no hours, a placeholder location), we say so instead of guessing.

import { hoursStatus } from '../live/venueHours';
import { formatDistance, walkMinutes, haversineM } from '../geo';

export const RADIUS_OPTIONS = [500, 1000, 2000, 5000];

// Places whose exact coordinates are shared by this many catalog rows were geocoded to a
// placeholder point (a city centre) by the original import, so their distance is unknown.
const SHARED_POINT_THRESHOLD = 3;

const pointKey = (lat, lng) => `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;

export function approxPointSet(catalogRows) {
  const counts = new Map();
  for (const r of catalogRows ?? []) {
    if (r.kind !== 'venue' || r.lat == null || r.lng == null) continue;
    const k = pointKey(r.lat, r.lng);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const out = new Set();
  counts.forEach((n, k) => { if (n >= SHARED_POINT_THRESHOLD) out.add(k); });
  return out;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ageLabel(iso, now = new Date()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} d ago`;
  const dt = new Date(t);
  return `${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

// The same age as structured parts, so the UI can say it in any language.
export function ageParts(iso, now = new Date()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const mins = Math.max(0, Math.round((now.getTime() - t) / 60000));
  if (mins < 2) return { k: 'justNow' };
  if (mins < 60) return { k: 'min', n: mins };
  const h = Math.round(mins / 60);
  if (h < 24) return { k: 'h', n: h };
  const d = Math.round(h / 24);
  if (d < 14) return { k: 'd', n: d };
  return { k: 'date', date: new Date(t) };
}

// Where a result's facts come from, in words a traveller understands.
export function sourceLabel(row, now = new Date()) {
  if (row.origin === 'osm') {
    return { key: 'osm', text: `OpenStreetMap · ${row.cached ? `saved ${ageLabel(row.fetchedAt, now)}` : 'fetched now'}`, tk: row.cached ? 'radar.src_osmSaved' : 'radar.src_osmNow', at: row.cached ? row.fetchedAt : undefined };
  }
  if (row.kind === 'event') return { key: 'event', text: 'Listed event', tk: 'radar.src_event' };
  if (row.source === 'manual') return { key: 'curated', text: `Added by Purday · ${ageLabel(row.dataAsOf, now) ?? 'date unknown'}`, tk: 'radar.src_curated', at: row.dataAsOf ?? null };
  return { key: 'imported', text: `Imported listing · ${ageLabel(row.dataAsOf, now) ?? 'date unknown'}`, tk: 'radar.src_imported', at: row.dataAsOf ?? null };
}

function eventTiming(row, now) {
  const s = row.startsAt ? new Date(row.startsAt).getTime() : null;
  const e = row.endsAt ? new Date(row.endsAt).getTime() : null;
  if (s == null) return null;
  const t = now.getTime();
  if (s <= t && (e == null || e >= t)) return { live: true, text: 'On now', tk: 'radar.onNow' };
  // A date with no hour is stored as midnight there: say the day, never "starts in 5 h".
  if (/T(22|23):00:00/.test(new Date(s).toISOString()) && new Date(s).toISOString().slice(11, 13) === (row.market === 'ZW' ? '22' : '23')) return { live: false, text: 'Tomorrow', tk: 'radar.tomorrow' };
  const mins = Math.round((s - t) / 60000);
  if (mins <= 0) return null;
  if (mins < 60) return { live: false, text: `Starts in ${mins} min`, tk: 'radar.startsMin', tv: { n: mins } };
  return { live: false, text: `Starts in ${Math.round(mins / 60)} h`, tk: 'radar.startsH', tv: { n: Math.round(mins / 60) } };
}

// Open-now status from the venue's own opening hours (catalog) or OSM's opening_hours
// is too free-form to evaluate honestly, so OSM rows just show the raw text.
function openState(row, now) {
  if (row.origin === 'osm') {
    return row.tags?.opening_hours ? { known: false, text: `Hours: ${row.tags.opening_hours}`, tk: 'radar.hoursRaw', tv: { h: row.tags.opening_hours } } : null;
  }
  const st = hoursStatus(row.hours, now);
  if (!st) return null;
  if (st.open) {
    if (st.closesInMins != null && st.closesInMins <= 60) return { known: true, open: true, text: `Open · closes in ${st.closesInMins} min`, tk: 'radar.openClosesMin', tv: { n: st.closesInMins } };
    return { known: true, open: true, text: 'Open now', tk: 'place.openNow' };
  }
  if (st.opensInMins != null && st.opensInMins <= 120) return { known: true, open: false, text: `Opens in ${st.opensInMins} min`, tk: 'radar.opensMin', tv: { n: st.opensInMins } };
  return { known: true, open: false, text: 'Closed now', tk: 'place.closedNow' };
}

// Normalise catalog + OSM rows into one shape.
export function buildResults({ catalog = [], osm = null, now = new Date() } = {}) {
  const approx = approxPointSet(catalog);
  const rows = [];
  for (const c of catalog) {
    const isApprox = c.kind === 'venue' && approx.has(pointKey(c.lat, c.lng));
    rows.push({
      key: `${c.kind}-${c.id}`,
      origin: 'catalog',
      kind: c.kind,
      id: c.id,
      name: c.name,
      category: c.category ?? 'other',
      lat: c.lat, lng: c.lng,
      distanceM: isApprox ? null : c.distance_m,
      bearing: isApprox ? null : c.bearing_deg,
      approxLocation: isApprox,
      rating: c.rating, reviewCount: c.review_count, communityRating: c.community_rating,
      cover: c.cover_image_url, hours: c.hours,
      pricePerPerson: c.price_per_person, priceLevel: c.price_level,
      isGem: !!c.is_gem && c.kind === 'venue',
      source: c.source, dataAsOf: c.data_as_of,
      startsAt: c.starts_at, endsAt: c.ends_at,
      venueId: c.venue_id, venueName: c.venue_name,
      recentPosts: c.recent_posts ?? 0,
    });
  }
  for (const o of osm?.items ?? []) {
    rows.push({
      key: `osm-${o.osm_id}`,
      origin: 'osm',
      kind: 'place',
      id: o.osm_id,
      name: o.name,
      category: o.category,
      lat: o.lat, lng: o.lng,
      distanceM: o.distance_m, bearing: o.bearing_deg,
      approxLocation: false,
      tags: o.tags ?? {},
      cached: !!osm.cached, fetchedAt: osm.fetchedAt,
    });
  }
  return rows.map((r) => {
    const open = openState(r, now);
    const timing = r.kind === 'event' ? eventTiming(r, now) : null;
    return {
      ...r,
      open,
      timing,
      sourceInfo: sourceLabel(r, now),
      distanceText: r.approxLocation ? 'Location approximate' : formatDistance(r.distanceM),
      walkMins: r.approxLocation ? null : walkMinutes(r.distanceM),
    };
  });
}

// The lanes, in the order that matters when you're standing somewhere deciding what to
// do: things happening now, places open now, the standouts, everything else, then the
// OSM extras. Each result appears in exactly one lane.
export function laneResults(results, { category = 'all' } = {}) {
  const pick = category === 'all' ? results : results.filter((r) => r.category === category);
  const used = new Set();
  const take = (pred, sort) => {
    const out = pick.filter((r) => !used.has(r.key) && pred(r));
    if (sort) out.sort(sort);
    out.forEach((r) => used.add(r.key));
    return out;
  };
  const byDist = (a, b) => (a.distanceM ?? 1e9) - (b.distanceM ?? 1e9);
  const lanes = [
    { id: 'happening', title: 'Happening now & soon', items: take((r) => r.kind === 'event' && r.timing, (a, b) => new Date(a.startsAt) - new Date(b.startsAt)) },
    { id: 'gems', title: 'Standouts nearby', items: take((r) => r.isGem && r.open?.open !== false, byDist) },
    { id: 'open', title: 'Open right now', items: take((r) => r.open?.known && r.open.open, byDist) },
    { id: 'around', title: 'Around you', items: take((r) => r.origin === 'catalog' && !r.approxLocation, byDist) },
    { id: 'osm', title: 'More from OpenStreetMap', items: take((r) => r.origin === 'osm', byDist) },
    { id: 'approx', title: 'In the area · location approximate', items: take(() => true) },
  ];
  return lanes.filter((l) => l.items.length);
}

// Why this one: only what a row really holds, strongest first.
export function whyHere(r) {
  const why = [];
  if (r.timing?.live) why.push({ tk: 'radar.onNow' });
  if (r.recentPosts) why.push(r.recentPosts === 1 ? { tk: 'radar.moments1' } : { tk: 'radar.momentsN', tv: { n: r.recentPosts } });
  if (Number(r.rating) >= 4.5 && r.reviewCount >= 50) why.push({ tk: 'radar.whyRated', tv: { r: Number(r.rating).toFixed(1), n: r.reviewCount } });
  if (r.open?.known && r.open.open) why.push({ tk: 'place.openNow' });
  if (r.walkMins && r.walkMins <= 5) why.push({ tk: 'radar.minWalk', tv: { n: r.walkMins } });
  return why.slice(0, 3);
}
// Others of the same kind within reach of it: open ones first, then the closest to it.
export function similarTo(results, row, max = 3) {
  if (!row || row.kind === 'event' || row.approxLocation || !row.category || row.category === 'other') return [];
  return results.filter((r) => r.key !== row.key && r.kind !== 'event' && !r.approxLocation && r.category === row.category && !(r.open?.known && !r.open.open))
    .map((r) => ({ row: r, apartM: haversineM({ lat: row.lat, lng: row.lng }, { lat: r.lat, lng: r.lng }) })).filter((x) => x.apartM != null && x.apartM <= 1500)
    .sort((a, b) => (b.row.open?.open ? 1 : 0) - (a.row.open?.open ? 1 : 0) || a.apartM - b.apartM).slice(0, max);
}

export function categoriesIn(results) {
  const counts = new Map();
  for (const r of results) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, n }));
}

// Sonar position for a result: bearing clockwise from north, distance scaled to the
// scope radius. Returns null when the location is approximate (never plot a guess).
export function blipPosition(row, radiusM, sizePx) {
  if (row.distanceM == null || row.bearing == null) return null;
  const r = Math.min(row.distanceM / radiusM, 1) * (sizePx / 2 - 10);
  const rad = (row.bearing * Math.PI) / 180;
  return { x: sizePx / 2 + r * Math.sin(rad), y: sizePx / 2 - r * Math.cos(rad) };
}

// OpenStreetMap tile maths (used by lib/radar/osm.js; pure so it is tested here).
export const OSM_TILE = 0.01;
export function tilesForCircle(lat, lng, radiusM, max = 9) {
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.max(Math.cos((lat * Math.PI) / 180), 0.2));
  const keys = [];
  for (let a = Math.floor((lat - dLat) / OSM_TILE); a <= Math.floor((lat + dLat) / OSM_TILE); a++) {
    for (let b = Math.floor((lng - dLng) / OSM_TILE); b <= Math.floor((lng + dLng) / OSM_TILE); b++) {
      keys.push({ a, b, key: `${a}:${b}`, cLat: (a + 0.5) * OSM_TILE, cLng: (b + 0.5) * OSM_TILE });
    }
  }
  keys.sort((x, y) => ((x.cLat - lat) ** 2 + (x.cLng - lng) ** 2) - ((y.cLat - lat) ** 2 + (y.cLng - lng) ** 2));
  return keys.slice(0, max);
}

// OSM tags → Purday category. Only places worth going to.
export function osmCategory(t = {}) {
  const a = t.amenity, tr = t.tourism, l = t.leisure, h = t.historic;
  if (['restaurant', 'fast_food', 'food_court'].includes(a)) return 'restaurant';
  if (['cafe', 'ice_cream'].includes(a)) return 'cafe';
  if (['bar', 'pub', 'nightclub', 'biergarten'].includes(a)) return 'nightlife';
  if (['cinema', 'theatre', 'arts_centre'].includes(a)) return 'entertainment';
  if (['museum', 'gallery'].includes(tr)) return 'culture';
  if (['attraction', 'viewpoint', 'zoo', 'theme_park', 'aquarium'].includes(tr)) return 'tourism';
  if (['hotel', 'guest_house', 'hostel', 'motel', 'apartment'].includes(tr)) return 'hotel';
  if (['park', 'garden', 'nature_reserve', 'beach_resort', 'marina'].includes(l)) return 'outdoor';
  if (['sports_centre', 'water_park', 'fitness_centre', 'bowling_alley', 'escape_game', 'amusement_arcade'].includes(l)) return 'sports';
  if (['monument', 'memorial', 'castle', 'ruins', 'archaeological_site', 'fort', 'palace', 'city_gate'].includes(h)) return 'culture';
  return null;
}

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9؀-ۿ]+/g, '');

// Drop OSM places the catalog already has (same or contained name within 120 m).
export function dedupeOsm(osmItems, catalog, distanceFn) {
  const names = (catalog ?? []).filter((c) => c.kind === 'venue')
    .map((c) => ({ n: norm(c.name), lat: c.lat, lng: c.lng }));
  return (osmItems ?? []).filter((it) => {
    const n = norm(it.name);
    return !names.some((c) => c.n && n && (c.n === n || c.n.includes(n) || n.includes(c.n))
      && distanceFn({ lat: c.lat, lng: c.lng }, { lat: it.lat, lng: it.lng }) < 120);
  });
}

// Follow mode: rescan when you have moved a meaningful distance (a quarter of the scan
// radius, at least 150 m), or every 5 minutes if you have moved at all. Location is
// watched only while the Radar screen is open, in the foreground, with follow switched on.
export const FOLLOW_MIN_MOVE_M = 150;
export const FOLLOW_MAX_AGE_MS = 5 * 60 * 1000;
export function followShouldRescan({ last, pos, radiusM, lastAt, now }) {
  if (!last) return true;
  const moved = haversineM(last, pos);
  if (moved == null) return false;
  if (moved >= Math.max(FOLLOW_MIN_MOVE_M, radiusM * 0.25)) return true;
  return moved >= 40 && now - lastAt >= FOLLOW_MAX_AGE_MS;
}
