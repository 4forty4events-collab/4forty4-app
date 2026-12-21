import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { overpassQuery } from './radar/osm';
import { haversineM } from './geo';

// Practical things near a place: pharmacy, cash, parking, fuel, transport, groceries,
// toilets, clinics. From OpenStreetMap (ODbL, attributed where shown), fetched from the
// device like Radar, for a ~700 m box around the PLACE (never the person's position).
// Cached per place for 7 days. Only named or clearly-typed real map features are listed;
// nothing is inferred, and an unavailable map is reported as unavailable, not as "none".
export const ESSENTIAL_KINDS = ['transit', 'pharmacy', 'cash', 'parking', 'groceries', 'fuel', 'toilets', 'health'];
const TTL = 7 * 24 * 3600e3;
const R = 700;

export function essentialKind(t = {}) {
  if (t.amenity === 'pharmacy' || t.healthcare === 'pharmacy') return 'pharmacy';
  if (t.amenity === 'atm' || t.amenity === 'bank' || t.amenity === 'bureau_de_change') return 'cash';
  if (t.amenity === 'parking' && t.access !== 'private') return 'parking';
  if (t.amenity === 'fuel') return 'fuel';
  if (t.amenity === 'toilets') return 'toilets';
  if (['hospital', 'clinic', 'doctors'].includes(t.amenity)) return 'health';
  if (['supermarket', 'convenience'].includes(t.shop)) return 'groceries';
  if (t.railway === 'station' || t.railway === 'halt' || t.station === 'subway' || t.railway === 'tram_stop'
      || t.amenity === 'bus_station' || t.public_transport === 'station' || t.aerialway === 'station') return 'transit';
  return null;
}

export function essentialsQuery(lat, lng) {
  const dLat = R / 111320; const dLng = R / (111320 * Math.cos((lat * Math.PI) / 180));
  const b = `${lat - dLat},${lng - dLng},${lat + dLat},${lng + dLng}`;
  return `[out:json][timeout:25];(
    nw["amenity"~"^(pharmacy|atm|bank|bureau_de_change|parking|fuel|toilets|hospital|clinic|doctors|bus_station)$"](${b});
    nw["shop"~"^(supermarket|convenience)$"](${b});
    nw["railway"~"^(station|halt|tram_stop)$"](${b});
    nw["station"="subway"](${b}); nw["aerialway"="station"](${b});
  );out center tags 300;`;
}

// Pure: elements -> nearest few per kind, sorted by distance.
export function groupEssentials(elements, lat, lng, perKind = 2) {
  const by = {};
  for (const el of elements ?? []) {
    const t = el.tags ?? {}; const kind = essentialKind(t);
    const la = el.lat ?? el.center?.lat; const ln = el.lon ?? el.center?.lon;
    if (!kind || typeof la !== 'number' || typeof ln !== 'number') continue;
    const m = Math.round(haversineM({ lat, lng }, { lat: la, lng: ln }) ?? Infinity);
    if (m > R * 1.2) continue;
    (by[kind] ??= []).push({ id: `${el.type}/${el.id}`, kind, name: t.name ?? t['name:fr'] ?? t['name:ar'] ?? null, brand: t.brand ?? t.operator ?? null, m, lat: la, lng: ln, hours: t.opening_hours ?? null, fee: t.fee ?? null });
  }
  const out = [];
  for (const k of ESSENTIAL_KINDS) {
    const list = (by[k] ?? []).sort((a, b) => a.m - b.m);
    // Unnamed parking/toilets/cash machines are still useful; unnamed shops are not listed.
    const keep = list.filter((x) => x.name || ['parking', 'toilets', 'cash', 'transit'].includes(k)).slice(0, perKind);
    out.push(...keep);
  }
  return out;
}

export async function fetchEssentials(placeId, lat, lng, signal) {
  const key = `essentials_v1:${placeId}`;
  try {
    const c = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
    if (c && Date.now() - c.at < TTL) return { status: 'cached', fetchedAt: c.at, items: c.items };
  } catch { /* ignore */ }
  try {
    const body = await overpassQuery(essentialsQuery(lat, lng), signal);
    const items = groupEssentials(body?.elements, lat, lng);
    try { await AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), items })); } catch { /* full */ }
    return { status: 'live', fetchedAt: Date.now(), items };
  } catch (e) {
    return { status: 'unavailable', items: [], error: String(e?.message ?? e) };
  }
}

export function useEssentials(place, enabled = true) {
  const ok = enabled && place?.id && typeof place?.lat === 'number' && typeof place?.lng === 'number';
  return useQuery({ queryKey: ['essentials', place?.id], queryFn: ({ signal }) => fetchEssentials(place.id, place.lat, place.lng, signal), enabled: !!ok, staleTime: TTL, retry: false });
}
