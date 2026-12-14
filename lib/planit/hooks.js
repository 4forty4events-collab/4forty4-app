import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchTripAlternatives, addAlternative, removeAlternative, switchToAlternative,
  cancelStop, reopenStop, applyPlanChanges, fetchPlanVersion, searchAlternatives,
  addCustomStop, addPlacedStop,
} from './planitRepository';
import { fetchTripItems } from '../coordination/coordinationRepository';

// Query keys follow the coordination module's convention: ['<thing>', tripId].
const altKey = (tripId) => ['tripAlternatives', tripId ?? null];

function useInvalidateTrip(tripId) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
    qc.invalidateQueries({ queryKey: altKey(tripId) });
    qc.invalidateQueries({ queryKey: ['planVersion', tripId] });
    qc.invalidateQueries({ queryKey: ['tripCards'] });
  };
}

export function useTripAlternatives(tripId) {
  return useQuery({
    queryKey: altKey(tripId),
    queryFn: () => fetchTripAlternatives(tripId),
    enabled: !!tripId,
    staleTime: 30_000,
  });
}

// itemId -> alternatives[], memoised so cards re-render only when the list changes.
export function useAlternativesByItem(tripId) {
  const q = useTripAlternatives(tripId);
  const byItem = useMemo(() => {
    const m = new Map();
    (q.data ?? []).forEach((a) => { if (!m.has(a.itemId)) m.set(a.itemId, []); m.get(a.itemId).push(a); });
    return m;
  }, [q.data]);
  return { ...q, byItem };
}

// Optimistic add/remove of a backup, rolled back on failure so the UI never claims a
// backup exists that the server refused.
export function useAddAlternative(tripId) {
  const qc = useQueryClient();
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({
    mutationFn: ({ itemId, target, rank }) => addAlternative(itemId, target, { rank }),
    // Show the saved backup now; the refetch in onSettled reconciles.
    onSuccess: async (alt) => {
      await qc.cancelQueries({ queryKey: altKey(tripId) });
      if (alt?.id) qc.setQueryData(altKey(tripId), (old) => [...(old ?? []).filter((a) => a.id !== alt.id), alt]);
    },
    onSettled: invalidate,
  });
}

export function useRemoveAlternative(tripId) {
  const qc = useQueryClient();
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({
    mutationFn: (altId) => removeAlternative(altId),
    onMutate: async (altId) => {
      await qc.cancelQueries({ queryKey: altKey(tripId) });
      const prev = qc.getQueryData(altKey(tripId));
      qc.setQueryData(altKey(tripId), (old) => (old ?? []).filter((a) => a.id !== altId));
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(altKey(tripId), ctx.prev); },
    onSettled: invalidate,
  });
}

export function useSwitchToAlternative(tripId) {
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({
    mutationFn: ({ itemId, altId, keepOriginal }) => switchToAlternative(itemId, altId, keepOriginal),
    onSettled: invalidate,
  });
}

export function useCancelStop(tripId) {
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({ mutationFn: (itemId) => cancelStop(itemId), onSettled: invalidate });
}

export function useReopenStop(tripId) {
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({ mutationFn: (itemId) => reopenStop(itemId), onSettled: invalidate });
}

export function usePlanVersion(tripId) {
  return useQuery({ queryKey: ['planVersion', tripId ?? null], queryFn: () => fetchPlanVersion(tripId), enabled: !!tripId });
}

// `preview` (optional) is the plan as it will look after the ops — computed by the same
// pure applyOps the What-If preview uses. It is shown while the write is in flight, its
// new stops marked isPreview, and rolled back if the server refuses.
export function useApplyPlanChanges(tripId) {
  const qc = useQueryClient();
  const invalidate = useInvalidateTrip(tripId);
  const itinKey = ['tripItinerary', tripId ?? null];
  return useMutation({
    mutationFn: ({ baseVersion, ops }) => applyPlanChanges(tripId, baseVersion, ops),
    onMutate: async ({ preview }) => {
      if (!preview) return null;
      await qc.cancelQueries({ queryKey: itinKey });
      const prev = qc.getQueryData(itinKey);
      if (prev) qc.setQueryData(itinKey, { ...prev, items: preview });
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(itinKey, ctx.prev); },
    // apply_plan_changes returns the new version: use it, so an immediate second
    // change isn't refused as stale while the version refetch is still in flight.
    onSuccess: (version) => {
      if (Number.isInteger(version)) qc.setQueryData(['planVersion', tripId ?? null], version);
      // The write is committed: the new stop IS saved, only its real id isn't known here
      // yet. Drop "Saving…" now (it stays inert until the id arrives), then fetch just the
      // stops — one round trip — to swap in the real rows.
      qc.setQueryData(itinKey, (old) => (old
        ? { ...old, items: (old.items ?? []).map((it) => (it.isPreview ? { ...it, isPreview: false, awaitingId: true } : it)) }
        : old));
      fetchTripItems(tripId)
        .then((items) => qc.setQueryData(itinKey, (old) => (old ? { ...old, items } : old)))
        .catch(() => {}); // the full refetch in onSettled still reconciles
    },
    onSettled: invalidate,
  });
}

export function useAddCustomStop(tripId, addedBy) {
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({
    mutationFn: ({ place, ...opts }) => addCustomStop(tripId, place, { ...opts, addedBy }),
    onSettled: invalidate,
  });
}

export function useAddPlacedStop(tripId, addedBy) {
  const invalidate = useInvalidateTrip(tripId);
  return useMutation({
    mutationFn: ({ target, ...opts }) => addPlacedStop(tripId, target, { ...opts, addedBy }),
    onSettled: invalidate,
  });
}

export function useAlternativeSearch({ market, stop, mode, excludeIds, enabled = true }) {
  return useQuery({
    queryKey: ['altSearch', market ?? null, stop?.id ?? null, stop?.targetId ?? null, mode, (excludeIds ?? []).join(',')],
    queryFn: () => searchAlternatives({ market, stop, mode, excludeIds }),
    enabled: !!market && !!stop && enabled,
    staleTime: 5 * 60_000,
  });
}
