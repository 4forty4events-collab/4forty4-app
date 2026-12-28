// Neighbourhoods for search: a name and the approximate centre of the area. Searching an
// area means "places within AREA_RADIUS_M of that centre" — the screen says exactly that,
// and only areas with at least MIN_PLACES catalogued places within reach are offered,
// counted from real venue coordinates (useAreaCounts).
//
// Why not venues.city: that column holds the harvest sector a venue was found from
// (most Algiers venues read "Alger Centre"), so it can't say which neighbourhood a
// place is in.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { fetchAll } from '../fetchAll';
import { haversineM } from '../geo';
import { AREAS, areaName } from './areaList';

export { AREAS, areaName };

export const AREA_RADIUS_M = 1200;
const MIN_PLACES = 3;


// Real counts: how many catalogued places sit within AREA_RADIUS_M of each centre.
export function useAreaCounts(market) {
  return useQuery({
    queryKey: ['areaCounts', market],
    enabled: !!AREAS[market],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const data = await fetchAll(() => supabase.from('venues').select('id, latitude, longitude')
        .eq('market', market).eq('is_stub', false).not('latitude', 'is', null));
      return (AREAS[market] ?? []).map((a) => ({
        ...a,
        count: (data ?? []).filter((v) => (haversineM(a, { lat: v.latitude, lng: v.longitude }) ?? Infinity) <= AREA_RADIUS_M).length,
      })).filter((a) => a.count >= MIN_PLACES).sort((x, y) => y.count - x.count);
    },
  });
}
