import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { overpassQuery } from './radar/osm';
import { essentialsQuery, groupEssentials } from './essentialsModel';

export { ESSENTIAL_KINDS, essentialKind } from './essentialsModel';

// Practical things near a place: pharmacy, cash, parking, fuel, transport, groceries,
// toilets, clinics. From OpenStreetMap (ODbL, attributed where shown), fetched from the
// device like Radar, for a ~700 m box around the PLACE (never the person's position).
// Cached per place for 7 days. Only named or clearly-typed real map features are listed;
// nothing is inferred, and an unavailable map is reported as unavailable, not as "none".
const TTL = 7 * 24 * 3600e3;

export async function fetchEssentials(placeId, lat, lng, signal) {
  const key = `essentials_v1:${placeId}`;
  try {
    const c = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
    if (c && Date.now() - c.at < TTL) return { status: 'cached', fetchedAt: c.at, items: c.items };
  } catch { /* ignore */ }
  try {
    const body = await overpassQuery(essentialsQuery(lat, lng), signal, { race: true });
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
