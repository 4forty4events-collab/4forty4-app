import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';

// Every place whose character we can source (venues.moments), with where it is: enough to know which
// cities have something to show and of what kind. One small read, shared by the shelf and the city page.
export function useCityRows(market, enabled = true) {
  return useQuery({
    queryKey: ['cities', market], enabled: enabled && market === 'DZ', staleTime: 30 * 60e3,
    queryFn: async () => { const { data, error } = await supabase.from('venues').select('id, name, category, latitude, longitude, cover_image_url, moments').eq('market', market).eq('is_stub', false).not('moments', 'is', null).order('id').limit(1000); if (error) throw error; return data ?? []; },
  });
}
