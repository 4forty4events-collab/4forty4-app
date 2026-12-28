// What a conversation can do besides text: replies, corrections, photos, outings.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { photosAvailable, uploadPhoto, viewUrl } from './photos';

export const EDIT_MS = 15 * 60_000; // the same quarter of an hour the database allows
export const canEditNow = (m) => !m.voiceId && !m.photoId && !m.tripId && !m.venueId && !m.eventId && Date.now() - Date.parse(m.createdAt) < EDIT_MS;

// Off until the migration is there: then nothing about any of this is drawn.
export const useChatExtras = (enabled) => useQuery({ queryKey: ['chatExtras'], enabled, staleTime: 10 * 60_000, retry: 3,
  // Only "there is no such table" means no; a dropped request is asked again.
  queryFn: async () => { const { error } = await supabase.from('chat_photos').select('id').limit(1); if (error && !/42P01|PGRST205/.test(error.code ?? '')) throw error; return !error; } }).data === true;
export const usePhotosAvailable = (enabled) => useQuery({ queryKey: ['photosAvailable'], queryFn: photosAvailable, enabled, staleTime: 10 * 60_000, retry: false }).data === true;
export const usePhotoUrl = (id) => useQuery({ queryKey: ['chatPhoto', id], queryFn: () => viewUrl(id), enabled: !!id, staleTime: 8 * 60_000, gcTime: 8 * 60_000, retry: 1 });

export async function editMessage(where, id, body) {
  const { error } = await supabase.rpc('edit_message', { p_where: where, p_id: id, p_body: body });
  if (error) throw error;
}
// One insert for everything that isn't plain text. `to`: { peerId } | { groupId } | { tripId }.
export async function sendExtra({ meId, to, photo, trip, venueId, eventId, body }) {
  if (photo) await uploadPhoto(photo, to);
  const table = to.tripId ? 'trip_messages' : to.groupId ? 'group_messages' : 'direct_messages';
  let token = null;
  if (trip && !trip.isPublic) { const { data, error } = await supabase.rpc('outing_invite', { p_trip: trip.id }); if (error) throw error; token = data.token; }
  const row = { body: body ?? '…', ...(to.tripId ? { trip_id: to.tripId, user_id: meId } : to.groupId ? { group_id: to.groupId, sender_id: meId } : { recipient_id: to.peerId, sender_id: meId }) };
  if (photo) row.photo_id = photo.id; if (trip) { row.trip_id = trip.id; if (token) row.trip_token = token; } if (venueId) row.venue_id = venueId; if (eventId) row.event_id = eventId;
  const { error } = await supabase.from(table).insert(row); if (!error) return;
  // The first attempt landed and only its answer was lost: already sent, not an error.
  if (photo) { const { data } = await supabase.from(table).select('id').eq('photo_id', photo.id).maybeSingle(); if (data) return; }
  throw error;
}
