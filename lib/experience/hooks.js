// The data behind Discover: one set of candidates for every section, then one decision.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { normalizeVenue } from '../feed';
import { useMarketClock } from '../moment/hooks';
import { useTaste } from '../taste/useTaste';
import { useLocation } from '../../providers/LocationProvider';
import { haversineM } from '../geo';
import { cityAt } from '../places/cities';
import { composeHome } from './compose';
import { pickCards } from './picks';
import { useShown } from './memory';

const COLS = 'id,name,category,city,address,description,latitude,longitude,cover_image_url,rating,review_count,hours,price_per_person,price_type,price_estimated,menu_status,market,tags,source,is_stub,created_at,moments';
// Places that could have a reason to be recommended: we hold their hours, a fact, a description, or a
// rating worth showing. About a third of the catalogue; the rest is found by search and in the lists.
const WORTH = 'hours.not.is.null,moments.not.is.null,description.not.is.null,category.eq.nightlife,rating.gte.4.2';
const PAGE = 1000;
const page = async (market, from, count) => { const r = await supabase.from('venues').select(COLS, count ? { count: 'exact' } : undefined).eq('market', market).eq('is_stub', false).neq('category', 'travel').or(WORTH).order('id').range(from, from + PAGE - 1); if (r.error) throw r.error; return r; };
export function useExperiencePool(market, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['experiencePool', market], enabled: !!market && enabled, staleTime: 10 * 60e3,
    queryFn: async () => { const a = await page(market, 0, true); const more = []; for (let i = PAGE; i < (a.count ?? 0); i += PAGE) more.push(page(market, i)); const rest = await Promise.all(more); return [a, ...rest].flatMap((r) => r.data ?? []).map(normalizeVenue); },
  });
}
export const CENTRES = { DZ: { lat: 36.7538, lng: 3.0588 }, ZW: { lat: -17.8292, lng: 31.0522 } };
// Where "here" is: the person, when they are somewhere we know places; else the main city.
export function useHere(market, places) {
  const { coords } = useLocation();
  return useMemo(() => { const near = coords && places?.some((p) => p.latitude != null && haversineM(coords, { lat: p.latitude, lng: p.longitude }) < 30e3); return { centre: near ? { lat: coords.lat, lng: coords.lng } : CENTRES[market] ?? null, located: !!near, city: near ? cityAt(coords.lat, coords.lng)?.key ?? null : null }; }, [coords, places, market]);
}
export function useHome(market, { events = [], skip = [], enabled = true } = {}) {
  const pool = useExperiencePool(market, { enabled }); const now = useMarketClock(market); const { taste, enabled: personal } = useTaste(); const shown = useShown(); const here = useHere(market, pool.data);
  const slot = Math.floor(now.getTime() / 600e3); // decided again every ten minutes, not every minute
  const home = useMemo(() => {
    if (!pool.data || !shown) return null;
    const h = composeHome({ places: pool.data, events, now, centre: here.centre, located: here.located, taste: personal ? taste : null, seen: personal ? shown.seen : {}, opened: personal ? shown.opened : {}, seed: shown.seed, known: personal && taste ? taste.knownIds : [], skip });
    const picks = pickCards(pool.data, { now, centre: here.centre, used: h.used }); picks.forEach((c) => h.used.add(c.face.item.id)); return { ...h, picks };
  }, [pool.data, shown, here, taste, personal, slot, events, skip]); // eslint-disable-line react-hooks/exhaustive-deps
  return { home, now, here, taste: personal ? taste : null, personal, isPending: pool.isPending || !shown, isError: pool.isError, places: pool.data };
}
