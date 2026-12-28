// Data + clock for the moment engine. The engine itself (./moment) is pure; this file
// is the only part that touches the network or timers.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { normalizeVenue } from '../feed';
import { marketNow } from '../live/venueHours';

// The market's wall clock, re-read every minute so "open until" stays true while a
// screen is open.
export function useMarketClock(market) {
  const [now, setNow] = useState(() => marketNow(market));
  useEffect(() => {
    setNow(marketNow(market));
    const id = setInterval(() => setNow(marketNow(market)), 60e3);
    return () => clearInterval(id);
  }, [market]);
  return now;
}

const COLS = 'id,name,category,city,address,latitude,longitude,cover_image_url,rating,review_count,hours,price_per_person,price_type,price_estimated,menu_status,market,tags,source,is_stub,created_at,moments';

// Every venue whose opening hours we hold (~700 in Algiers), best-rated first. Only these
// can honestly be called "open now" or put into a timed plan, so this one cached set is the
// candidate pool for Right now, place-page chains and Radar routes alike. Lean columns:
// about 50 KB gzipped.
export function useHoursVenues(market, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['momentVenues', market],
    enabled: !!market && enabled,
    staleTime: 10 * 60e3,
    queryFn: async () => {
      const { data, error } = await supabase.from('venues').select(COLS)
        .eq('market', market).eq('is_stub', false).not('hours', 'is', null)
        .order('rating', { ascending: false, nullsFirst: false }).limit(900);
      if (error) throw error;
      return (data ?? []).map(normalizeVenue);
    },
  });
}

// Places for the parts of the day: those above, plus the few made for the night whose hours
// nobody publishes. They are shown as unconfirmed, never as open.
export function useDayPlaces(market) {
  const known = useHoursVenues(market);
  const night = useQuery({
    queryKey: ['nightVenues', market], enabled: !!market, staleTime: 10 * 60e3,
    queryFn: async () => { const { data, error } = await supabase.from('venues').select(COLS).eq('market', market).eq('is_stub', false).is('hours', null).eq('category', 'nightlife').order('name').limit(80); if (error) throw error; return (data ?? []).map(normalizeVenue); },
  });
  return { data: known.data ? [...known.data, ...(night.data ?? [])] : undefined, isPending: known.isPending };
}
