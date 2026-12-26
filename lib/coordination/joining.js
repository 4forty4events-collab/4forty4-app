// Finding, inviting to and joining outings. The database decides who may do what
// (supabase/migrations/20261226160000_join_outings.sql); this only asks it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { webBase } from '../share';

export const inviteLink = (token) => `${webBase()}/join/${token}`;
export const outingLink = (tripId) => `${webBase()}/outings/${tripId}`;

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
}

// What someone who isn't on an outing may see of it. state: open | member | gone | expired |
// over | cancelled | full | signin
export function useOutingCard({ tripId = null, token = null, userId = null, enabled = true }) {
  return useQuery({
    queryKey: ['outingCard', token ?? tripId, userId],
    queryFn: () => rpc('outing_card', token ? { p_token: token } : { p_trip: tripId }),
    enabled: enabled && !!(token || tripId),
    staleTime: 0, networkMode: 'always', // offline: say so instead of waiting silently
  });
}

export function useJoinOuting(userId) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: ({ tripId, token }) => rpc('join_outing', token ? { p_token: token } : { p_trip: tripId }),
    onSuccess: (id) => Promise.all([
      qc.invalidateQueries({ queryKey: ['tripItinerary', id] }), qc.invalidateQueries({ queryKey: ['tripMessages', id] }),
      qc.invalidateQueries({ queryKey: ['trips', userId ?? null] }), qc.invalidateQueries({ queryKey: ['openOutings'] }), qc.invalidateQueries({ queryKey: ['tripCards'] }),
    ]),
  });
}

export function useOutingInvite(tripId, enabled) {
  return useQuery({ queryKey: ['outingInvite', tripId], queryFn: () => rpc('outing_invite', { p_trip: tripId }), enabled: !!tripId && enabled, staleTime: 0, retry: false, networkMode: 'always' });
}
export function useResetInvite(tripId) {
  const qc = useQueryClient();
  return useMutation({ networkMode: 'always', mutationFn: () => rpc('outing_invite', { p_trip: tripId, p_reset: true }), onSuccess: (d) => qc.setQueryData(['outingInvite', tripId], d) });
}

export function useOpenOutings({ market = null, hostId = null, userId = null, limit = 12 } = {}) {
  return useQuery({
    queryKey: ['openOutings', market, hostId, userId, limit],
    queryFn: async () => (await rpc('list_open_outings', { p_market: market, p_host: hostId, p_limit: limit }) ?? []).map((o) => ({
      id: o.id, title: o.title, startDate: o.start_date, endDate: o.end_date, live: o.live, stops: o.stops, people: o.people, cover: o.cover_url,
      host: { id: o.host_id, name: o.host_name, avatarUrl: o.host_avatar }, joined: o.joined,
    })),
  });
}

export function useEditOuting(tripId, userId) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ title, startDate, endDate }) => {
      const { data, error } = await supabase.from('collaborative_trips').update({ title, start_date: startDate, end_date: endDate }).eq('id', tripId).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Not allowed.');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] }); qc.invalidateQueries({ queryKey: ['trips', userId ?? null] }); },
  });
}
