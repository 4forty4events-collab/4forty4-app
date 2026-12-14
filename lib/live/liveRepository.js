import { supabase } from '../supabase';

// Live Outing Mode data layer. Every state change is an RPC, never a direct update:
// the lifecycle rules (which stop becomes current, what a check-in is worth, closing an
// outing without stranding a stop) belong on the server so two phones driving the same
// outing cannot disagree.

export async function startOuting(tripId) {
  const { error } = await supabase.rpc('start_outing', { p_trip: tripId });
  if (error) throw error;
}

// Returns { verified } — the SERVER's verdict on whether you were actually there.
// Coordinates are sent, measured, and discarded; they are never stored.
export async function checkInStop(itemId, coords) {
  const { data, error } = await supabase.rpc('check_in_stop', {
    p_item: itemId,
    p_lat: coords?.lat ?? null,
    p_lng: coords?.lng ?? null,
  });
  if (error) throw error;
  return { verified: !!data?.verified };
}

export async function completeStop(itemId) {
  const { error } = await supabase.rpc('complete_stop', { p_item: itemId });
  if (error) throw error;
}

export async function skipStop(itemId) {
  const { error } = await supabase.rpc('skip_stop', { p_item: itemId });
  if (error) throw error;
}

export async function endOuting(tripId) {
  const { error } = await supabase.rpc('end_outing', { p_trip: tripId });
  if (error) throw error;
}

// Presence is a WORD, not a position — 'en_route' | 'walking' | 'driving' | 'arrived' | 'running_late' |
// 'offline'. We never share anyone's location with the group.
export async function setPresence(tripId, state) {
  const { error } = await supabase.rpc('set_trip_presence', { p_trip: tripId, p_state: state });
  if (error) throw error;
}

// Rows older than PRESENCE_TTL_H are ignored. Presence has no scheduler expiring it —
// end_outing() deletes it and the FKs cascade, but neither covers the case that actually
// happens: someone taps "arrived", then closes the app and goes home. Without this the
// row would keep asserting they are there tomorrow.
//
// The cutoff is applied as a server-side filter (PostgREST .gt), not a client-side
// array filter, so a long-abandoned outing does not ship its whole stale roster over
// the wire just to have it dropped on arrival.
const PRESENCE_TTL_H = 6;

export async function fetchPresence(tripId) {
  const cutoff = new Date(Date.now() - PRESENCE_TTL_H * 3600_000).toISOString();
  const { data, error } = await supabase
    .from('trip_presence')
    .select('user_id, state, updated_at')
    .eq('trip_id', tripId)
    .gt('updated_at', cutoff);
  if (error) throw error;
  return (data ?? []).map((r) => ({ userId: r.user_id, state: r.state, updatedAt: r.updated_at }));
}
