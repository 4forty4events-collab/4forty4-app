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

export const AREA_RADIUS_M = 1200;
const MIN_PLACES = 3;

export const AREAS = {
  DZ: [
    { key: 'centre', en: 'Alger Centre', fr: 'Alger-Centre', ar: 'الجزائر الوسطى', lat: 36.7727, lng: 3.0590 },
    { key: 'casbah', en: 'Casbah', fr: 'La Casbah', ar: 'القصبة', lat: 36.7850, lng: 3.0600 },
    { key: 'babeloued', en: 'Bab El Oued', fr: 'Bab El Oued', ar: 'باب الوادي', lat: 36.7930, lng: 3.0510 },
    { key: 'telemly', en: 'Telemly', fr: 'Télemly', ar: 'تيليملي', lat: 36.7640, lng: 3.0470 },
    { key: 'belouizdad', en: 'Belouizdad', fr: 'Belouizdad', ar: 'بلوزداد', lat: 36.7530, lng: 3.0720 },
    { key: 'elbiar', en: 'El Biar', fr: 'El Biar', ar: 'الأبيار', lat: 36.7680, lng: 3.0300 },
    { key: 'hydra', en: 'Hydra', fr: 'Hydra', ar: 'حيدرة', lat: 36.7440, lng: 3.0420 },
    { key: 'benaknoun', en: 'Ben Aknoun', fr: 'Ben Aknoun', ar: 'بن عكنون', lat: 36.7570, lng: 3.0130 },
    { key: 'kouba', en: 'Kouba', fr: 'Kouba', ar: 'القبة', lat: 36.7270, lng: 3.0850 },
    { key: 'husseindey', en: 'Hussein Dey', fr: 'Hussein Dey', ar: 'حسين داي', lat: 36.7420, lng: 3.0950 },
    { key: 'bologhine', en: 'Bologhine', fr: 'Bologhine', ar: 'بولوغين', lat: 36.8030, lng: 3.0390 },
    { key: 'raishamidou', en: 'Raïs Hamidou', fr: 'Raïs Hamidou', ar: 'الرايس حميدو', lat: 36.8130, lng: 3.0150 },
    { key: 'cheraga', en: 'Chéraga', fr: 'Chéraga', ar: 'الشراقة', lat: 36.7600, lng: 2.9590 },
    { key: 'delyibrahim', en: 'Dely Ibrahim', fr: 'Dely Ibrahim', ar: 'دالي إبراهيم', lat: 36.7540, lng: 2.9830 },
    { key: 'elharrach', en: 'El Harrach', fr: 'El Harrach', ar: 'الحراش', lat: 36.7200, lng: 3.1330 },
    { key: 'babezzouar', en: 'Bab Ezzouar', fr: 'Bab Ezzouar', ar: 'باب الزوار', lat: 36.7200, lng: 3.1830 },
    { key: 'bordjelkiffan', en: 'Bordj El Kiffan', fr: 'Bordj El Kiffan', ar: 'برج الكيفان', lat: 36.7480, lng: 3.1930 },
  ],
};

export const areaName = (a, language) => (a ? a[language] ?? a.en : '');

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
