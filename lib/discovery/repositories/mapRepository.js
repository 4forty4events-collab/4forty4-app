import { supabase } from '../../supabase';

// Experiences for the map viewport.
//
// The query is a BOUNDING BOX, not a radius around the user: panning the map has to ask
// about where you are looking. `map_experiences` runs that box against the venues GiST
// index server-side, so the client never pulls a region's worth of rows down to filter
// them locally.
//
// Visibility is not decided here. The RPC reuses the same predicates as the feed —
// `is_public or is_trip_participant(...)` for outings, `hidden_user_ids()` for people —
// so an experience hidden from you in Discover cannot reappear through the map. There is
// deliberately no client-side filter to "help": a second copy of the rules is a second
// place for them to drift.

// Marker kinds the RPC can return.
export const MAP_KINDS = ['live_outing', 'upcoming_outing', 'live_spot'];

// Quantize a bounding box so that a few metres of drift does not count as a new viewport.
// ~3 decimal places is roughly 100 m, which is well under the size of any useful map
// region and turns a continuous pan into a small number of distinct cache keys.
export function quantizeBounds(b, places = 3) {
  if (!b) return null;
  const r = (v) => Number(v.toFixed(places));
  return {
    minLat: r(b.minLat), minLng: r(b.minLng),
    maxLat: r(b.maxLat), maxLng: r(b.maxLng),
  };
}

// Turn a react-native-maps region ({latitude, longitude, latitudeDelta, longitudeDelta})
// into the bounding box the RPC expects.
export function regionToBounds(region) {
  if (!region || region.latitude == null || region.latitudeDelta == null) return null;
  const halfLat = Math.abs(region.latitudeDelta) / 2;
  const halfLng = Math.abs(region.longitudeDelta) / 2;
  return {
    minLat: region.latitude - halfLat,
    maxLat: region.latitude + halfLat,
    minLng: region.longitude - halfLng,
    maxLng: region.longitude + halfLng,
  };
}

export async function fetchMapExperiences(bounds, { market, category = null, limit = 60 } = {}) {
  if (!bounds) return [];
  const { data, error } = await supabase.rpc('map_experiences', {
    p_min_lat: bounds.minLat,
    p_min_lng: bounds.minLng,
    p_max_lat: bounds.maxLat,
    p_max_lng: bounds.maxLng,
    p_market: market ?? null,
    p_limit: limit,
    // The map's category chip applies to BOTH layers. Filtering venues but not
    // experiences would make one chip mean two different things on one screen.
    p_category: category && category !== 'all' ? category : null,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    kind: r.kind,                       // 'live_outing' | 'upcoming_outing' | 'live_spot'
    id: r.id,
    title: r.title,
    category: r.category ?? null,
    latitude: r.lat,
    longitude: r.lng,
    placeName: r.place_name ?? null,
    placeId: r.place_id ?? null,
    startsAt: r.starts_at ?? null,
    status: r.status ?? null,
    participantCount: r.participant_count ?? 0,
    // How many people have posted from here in the window. A COUNT, never a person:
    // one marker per live poster would make the map a people-tracker.
    liveCount: r.live_count ?? 0,
    hostName: r.host_name ?? null,
    hostAvatar: r.host_avatar ?? null,
    coverUrl: r.cover_url ?? null,
    isLive: r.kind === 'live_outing' || r.kind === 'live_spot',
  }));
}
