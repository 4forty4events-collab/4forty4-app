import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { formatVenueTitle } from '../format';

// The day a post came out of: for posts made from an outing (posts.trip_id), the outing's
// route — but ONLY when that outing is public (a blueprint). Private outings return
// nothing, so a post never reveals a plan its owner kept to the group. One request for
// all visible posts.
export async function fetchDaysForTrips(tripIds) {
  const ids = Array.from(new Set((tripIds ?? []).filter(Boolean)));
  if (!ids.length) return new Map();
  const { data: trips, error } = await supabase.from('collaborative_trips').select('id, title, start_date, is_public').in('id', ids).eq('is_public', true);
  if (error) throw error;
  const pub = (trips ?? []).map((t) => t.id);
  if (!pub.length) return new Map();
  const { data: items, error: e2 } = await supabase.from('trip_items')
    .select('trip_id, start_time, day_date, sort_order, custom_place, venue:venues(name, category), event:events(title)')
    .in('trip_id', pub).order('day_date', { ascending: true }).order('sort_order', { ascending: true });
  if (e2) throw e2;
  const out = new Map();
  for (const t of trips) out.set(t.id, { tripId: t.id, title: t.title, startDate: t.start_date ?? null, stops: [] });
  for (const it of items ?? []) {
    const name = it.venue?.name ? formatVenueTitle(it.venue.name) : it.event?.title ?? it.custom_place?.name ?? null;
    if (name) out.get(it.trip_id)?.stops.push({ time: it.start_time ? String(it.start_time).slice(0, 5) : null, name, category: it.venue?.category ?? null });
  }
  for (const [k, d] of out) if (d.stops.length < 2) out.delete(k); // a "day" needs a route
  return out;
}

const EMPTY = new Map();
export function useDaysForPosts(tripIds) {
  const ids = Array.from(new Set((tripIds ?? []).filter(Boolean))).sort();
  return useQuery({
    queryKey: ['postDays', ids.join(',')],
    queryFn: () => fetchDaysForTrips(ids),
    enabled: ids.length > 0,
    staleTime: 60_000,
    placeholderData: EMPTY,
    retry: false,
  });
}
