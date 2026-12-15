// Outing shortlist: propose places, vote yes/no, see the ranking live.
// Tables: trip_candidates, trip_candidate_votes (migration 20261216120000), members-only RLS.
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { resolveSavedRows } from '../saves';
import { normalizeVenue, normalizeEvent } from '../feed';

export async function fetchShortlist(tripId) {
  const [cands, votes] = await Promise.all([
    supabase.from('trip_candidates').select('id, venue_id, event_id, note, proposed_by, created_at').eq('trip_id', tripId).order('created_at', { ascending: true }),
    supabase.from('trip_candidate_votes').select('candidate_id, user_id, value').eq('trip_id', tripId),
  ]);
  if (cands.error) throw cands.error;
  if (votes.error) throw votes.error;
  const rows = cands.data ?? [];
  // Same listing lookup as Saved, so a proposal shows the real photo, category and title.
  const items = await resolveSavedRows(rows.map((r) => ({ venue_id: r.venue_id, event_id: r.event_id, pinned: false })), normalizeVenue, normalizeEvent);
  const byKey = new Map(items.map((it) => [`${it.kind}-${it.id}`, it]));
  return {
    candidates: rows
      .map((r) => {
        const listing = byKey.get(r.venue_id ? `venue-${r.venue_id}` : `event-${r.event_id}`);
        return listing ? { id: r.id, listing, note: r.note, proposedBy: r.proposed_by, createdAt: r.created_at } : null;
      })
      .filter(Boolean),
    votes: (votes.data ?? []).map((v) => ({ candidateId: v.candidate_id, userId: v.user_id, value: v.value })),
  };
}

export async function proposeCandidate(tripId, { kind, id }, note = null) {
  const { error } = await supabase.from('trip_candidates').insert({
    trip_id: tripId,
    venue_id: kind === 'event' ? null : id,
    event_id: kind === 'event' ? id : null,
    note: note && note.trim() ? note.trim().slice(0, 140) : null,
  });
  // 23505: already proposed on this outing. That's the outcome the person wanted.
  if (error && error.code !== '23505') throw error;
  return { alreadyThere: error?.code === '23505' };
}

export async function setVote(candidateId, userId, value) {
  if (value === 0) {
    const { error } = await supabase.from('trip_candidate_votes').delete().eq('candidate_id', candidateId).eq('user_id', userId);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('trip_candidate_votes')
    .upsert({ candidate_id: candidateId, user_id: userId, value }, { onConflict: 'candidate_id,user_id' });
  if (error) throw error;
}

export async function withdrawCandidate(candidateId) {
  const { error } = await supabase.from('trip_candidates').delete().eq('id', candidateId);
  if (error) throw error;
}

export function useShortlist(tripId, enabled = true) {
  return useQuery({ queryKey: ['tripShortlist', tripId ?? null], queryFn: () => fetchShortlist(tripId), enabled: !!tripId && enabled });
}

// Optimistic vote: the tap shows immediately; the server result reconciles.
export function useSetVote(tripId, userId) {
  const qc = useQueryClient();
  const key = ['tripShortlist', tripId];
  return useMutation({
    mutationFn: ({ candidateId, value }) => setVote(candidateId, userId, value),
    onMutate: async ({ candidateId, value }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      qc.setQueryData(key, (old) => old && ({
        ...old,
        votes: [...old.votes.filter((v) => !(v.candidateId === candidateId && v.userId === userId)), ...(value ? [{ candidateId, userId, value }] : [])],
      }));
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useProposeCandidate(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ listing, note }) => proposeCandidate(tripId, listing, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripShortlist', tripId] }),
  });
}

export function useWithdrawCandidate(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (candidateId) => withdrawCandidate(candidateId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripShortlist', tripId] }),
  });
}
