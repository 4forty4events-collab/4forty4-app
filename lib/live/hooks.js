import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  startOuting, checkInStop, completeStop, skipStop, endOuting, setPresence, fetchPresence,
} from './liveRepository';

// Every live mutation invalidates the itinerary, because every one of them can move which
// stop is current — the server decides that, so the client re-reads rather than guessing.
function useLiveMutation(tripId, fn, extra) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (...args) => {
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['tripCards'] });
      extra?.(...args);
    },
  });
}

export function useStartOuting(tripId) {
  return useLiveMutation(tripId, () => startOuting(tripId));
}

export function useCheckInStop(tripId) {
  return useLiveMutation(tripId, ({ itemId, coords }) => checkInStop(itemId, coords));
}

export function useCompleteStop(tripId) {
  return useLiveMutation(tripId, (itemId) => completeStop(itemId));
}

export function useSkipStop(tripId) {
  return useLiveMutation(tripId, (itemId) => skipStop(itemId));
}

export function useEndOuting(tripId) {
  return useLiveMutation(tripId, () => endOuting(tripId));
}

// Group presence. Polls lightly while live; the workspace's realtime channel also
// invalidates it, so this is a safety net rather than the primary path.
export function useTripPresence(tripId, enabled = true) {
  return useQuery({
    queryKey: ['tripPresence', tripId ?? null],
    queryFn: () => fetchPresence(tripId),
    enabled: !!tripId && enabled,
    staleTime: 15_000,
    refetchInterval: enabled ? 45_000 : false,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useSetPresence(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (state) => setPresence(tripId, state),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripPresence', tripId] }),
  });
}
