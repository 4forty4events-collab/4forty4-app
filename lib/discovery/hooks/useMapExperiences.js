import { useQuery } from '@tanstack/react-query';
import { fetchMapExperiences, quantizeBounds } from '../repositories/mapRepository';

// Experiences for the current map viewport.
//
// Three things keep panning from becoming a request storm, and all three matter:
//
//  1. The caller debounces — the map fires region changes continuously while a finger is
//     down, and only the settled region is worth asking about.
//  2. The bounds are QUANTIZED into the query key, so a pan that ends a few metres from
//     where it started resolves to the same key and is served from cache rather than
//     refetched.
//  3. `keepPreviousData` holds the last markers on screen while the next box loads, so
//     the map does not blink empty on every pan.
//
// Guests get nothing: map_experiences is granted to `authenticated` only, because two of
// its three layers are about people the viewer has a relationship with.
export function useMapExperiences(bounds, { market, category = null, enabled = true, limit = 60 } = {}) {
  const q = quantizeBounds(bounds);
  return useQuery({
    queryKey: [
      'mapExperiences', market ?? null, category ?? 'all',
      q ? `${q.minLat},${q.minLng},${q.maxLat},${q.maxLng}` : null,
    ],
    queryFn: () => fetchMapExperiences(bounds, { market, category, limit }),
    enabled: !!enabled && !!q,
    staleTime: 60_000,
    placeholderData: (prev) => prev,   // keep the pins up while the next viewport loads
    // Additive layer: if the RPC is not deployed yet the map must still show its venues
    // rather than erroring the whole screen. Retrying would only produce identical
    // console noise on a screen that is behaving correctly.
    retry: false,
  });
}
