import { useCallback, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import {
  requestPlace, getMyVenueRequests, getUpcomingSavedEvents,
  createGroupTrip, getMyTrips, fetchTripItinerary, addTripItem, addTripItems, removeTripItem,
  updateTripItem, reorderTripItems, adminDeleteTrip, searchVenuesForPicker,
  fetchTripMessages, sendTripMessage,
  toggleTripReaction, pinTripMessage, markTripChatRead, fetchTripChatReads,
  setTripPublic, fetchPublicTrips, cloneTrip, subscribeToTrip, adminIngestItinerary,
  fetchBlueprints, rateBlueprint, bumpBlueprintClone,
  setTripBudget, setTripStatus,
  fetchTripExpenses, addTripExpense, deleteTripExpense,
} from './coordinationRepository';
import { normalizeExpense } from './expenses';
import { enrichTrips, enrichPlans } from './outingCards';
import { useOfflineBacked } from '../offline/offlinePack';

// ---- place requests --------------------------------------------------------
export function useMyVenueRequests(userId) {
  return useQuery({ queryKey: ['venueRequests', userId ?? null], queryFn: () => getMyVenueRequests(userId), enabled: !!userId });
}
export function useRequestPlace(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => requestPlace(userId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['venueRequests', userId ?? null] }),
  });
}

// ---- calendar --------------------------------------------------------------
export function useUpcomingSavedEvents(userId) {
  return useQuery({ queryKey: ['savedEvents', userId ?? null], queryFn: () => getUpcomingSavedEvents(userId), enabled: !!userId });
}

// ---- trips -----------------------------------------------------------------
export function useMyTrips(userId) {
  const q = useQuery({ queryKey: ['trips', userId ?? null], queryFn: () => getMyTrips(userId), enabled: !!userId });
  return useOfflineBacked(q, userId, 'trips');
}

// ---- blueprints ------------------------------------------------------------
export function useBlueprints(market) {
  return useQuery({ queryKey: ['blueprints', market ?? null], queryFn: () => fetchBlueprints({ market }), staleTime: 30_000 });
}

export function useRateBlueprint() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tripId, stars }) => rateBlueprint(tripId, stars),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['blueprints'] }),
  });
}

// Clone a blueprint into my own outings, then count the clone against the source.
export function useCloneBlueprint(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tripId) => {
      const trip = await cloneTrip(tripId);
      await bumpBlueprintClone(tripId);
      return trip;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['trips', userId ?? null] });
      qc.invalidateQueries({ queryKey: ['blueprints'] });
    },
  });
}

// Batched card enrichment (covers / rosters / counts) for the Outings list. Keyed on
// the id sets so it only refetches when the visible outings change.
export function useOutingEnrichment(tripIds, planIds) {
  const tKey = Array.from(new Set(tripIds ?? [])).sort().join(',');
  const pKey = Array.from(new Set(planIds ?? [])).sort().join(',');
  const trips = useQuery({ queryKey: ['tripCards', tKey], queryFn: () => enrichTrips(tripIds), enabled: tKey.length > 0, staleTime: 30_000 });
  const plans = useQuery({ queryKey: ['planCards', pKey], queryFn: () => enrichPlans(planIds), enabled: pKey.length > 0, staleTime: 30_000 });
  return { tripsMap: trips.data ?? {}, plansMap: plans.data ?? {} };
}
export function useCreateTrip(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data) => createGroupTrip(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips', userId ?? null] }),
  });
}
// userId (optional) turns on the offline pack for this outing.
export function useTripItinerary(tripId, userId = null) {
  const q = useQuery({ queryKey: ['tripItinerary', tripId ?? null], queryFn: () => fetchTripItinerary(tripId), enabled: !!tripId });
  return useOfflineBacked(q, userId, tripId ? `trip.${tripId}` : null, { isGone: (d) => !d?.trip });
}
// Own writes show immediately: the server's returned row goes straight into the cache,
// then a background refetch reconciles. Never wait on the realtime echo for your own write.
export function appendToItinerary(qc, tripId, item) {
  if (!item?.id) return;
  qc.setQueryData(['tripItinerary', tripId ?? null], (old) => (old
    ? { ...old, items: [...(old.items ?? []).filter((i) => i.id !== item.id), item] }
    : old));
}
export function useAddTripItem(tripId, addedBy) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ target, dayDate, note, sortOrder }) => addTripItem(tripId, target, { dayDate, note, sortOrder, addedBy }),
    onSuccess: async (item) => {
      await qc.cancelQueries({ queryKey: ['tripItinerary', tripId] });
      appendToItinerary(qc, tripId, item);
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['planVersion', tripId] }); // the insert bumped it
    },
  });
}
export function useRemoveTripItem(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId) => removeTripItem(itemId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] }),
  });
}
export function useAddTripItems(tripId, addedBy) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (items) => addTripItems(tripId, items, addedBy),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] }),
  });
}
export function useUpdateTripItem(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ...patch }) => updateTripItem(itemId, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['tripCards'] }); // a stop time can change the card's TONIGHT badge
    },
  });
}
export function useReorderTripItems(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orderedItems) => reorderTripItems(orderedItems),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] }),
  });
}
export function useAdminDeleteTrip(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tripId) => adminDeleteTrip(tripId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips', userId ?? null] }),
  });
}
// Venue picker search (manual "+ Add stop" / "Add to trip"). Debounce-friendly:
// key includes the term; enabled only once a market is known.
export function usePickerVenueSearch(market, term) {
  return useQuery({
    queryKey: ['venuePicker', market ?? null, (term ?? '').trim()],
    queryFn: () => searchVenuesForPicker(market, term),
    enabled: !!market,
    staleTime: 30000,
  });
}

// ---- public blueprints -----------------------------------------------------
export function useSetTripPublic(tripId, userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (isPublic) => setTripPublic(tripId, isPublic),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['trips', userId ?? null] });
      qc.invalidateQueries({ queryKey: ['publicTrips'] });
    },
  });
}
// ---- trip meta (budget / cancelled) ----------------------------------------
// Owner-only setters behind SECURITY DEFINER RPCs. Both refresh the itinerary AND
// the Outings list, since each drives a card affordance (budget bar / CANCELLED).
function useTripMetaMutation(tripId, userId, fn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['trips', userId ?? null] });
      qc.invalidateQueries({ queryKey: ['tripCards'] });
    },
  });
}
export function useSetTripBudget(tripId, userId) {
  return useTripMetaMutation(tripId, userId, ({ budget, currency }) => setTripBudget(tripId, budget, currency));
}
export function useSetTripStatus(tripId, userId) {
  return useTripMetaMutation(tripId, userId, (status) => setTripStatus(tripId, status));
}

export function usePublicTrips({ limit = 20 } = {}) {
  return useQuery({ queryKey: ['publicTrips', limit], queryFn: () => fetchPublicTrips({ limit }) });
}
export function useCloneTrip(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceTripId) => cloneTrip(sourceTripId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips', userId ?? null] }),
  });
}
export function useSubscribeToTrip(userId, tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => subscribeToTrip(tripId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      qc.invalidateQueries({ queryKey: ['trips', userId ?? null] });
    },
  });
}
export function useAdminIngest() {
  return useMutation({ mutationFn: (payload) => adminIngestItinerary(payload) });
}

// ---- trip chat -------------------------------------------------------------
// The newest PAGE messages, and more on request: "Load earlier" widens the window by a
// page and refetches. The cache key stays ['tripMessages', tripId] because the Realtime
// handler in TripWorkspaceScreen appends to it; later refetches keep the wider window.
const TRIP_PAGE = 50;
export function useTripMessages(tripId) {
  const win = useRef(TRIP_PAGE);
  const q = useQuery({
    queryKey: ['tripMessages', tripId ?? null],
    queryFn: () => fetchTripMessages(tripId, { limit: win.current }),
    enabled: !!tripId,
    // Live updates come from the Realtime channel in TripWorkspaceScreen (no polling).
  });
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const hasEarlier = (q.data?.length ?? 0) >= win.current;
  const loadEarlier = useCallback(async () => {
    win.current += TRIP_PAGE;
    setLoadingEarlier(true);
    try { await q.refetch(); } finally { setLoadingEarlier(false); }
  }, [q]);
  return { ...q, hasEarlier, loadEarlier, loadingEarlier };
}
export function useSendTripMessage(tripId, userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, payload, replyTo }) => sendTripMessage(tripId, userId, { body, payload, replyTo }),
    onSuccess: async (sent, variables) => {
      // Append the stored row now (deduped by id, so the realtime echo or a refetch
      // can't double it). Cancel first so an older in-flight fetch can't overwrite it.
      await qc.cancelQueries({ queryKey: ['tripMessages', tripId] });
      if (sent?.id) {
        qc.setQueryData(['tripMessages', tripId ?? null], (old) => (
          (old ?? []).some((m) => m.id === sent.id) ? old : [...(old ?? []), { ...sent, reactions: [] }]
        ));
      }
      qc.invalidateQueries({ queryKey: ['tripMessages', tripId] });
      // Fire the AI curator ONLY when the user tapped "Ask AI" — a plain Send posts
      // to group chat with no curator call (and no credit spend). ask_ai marks the
      // request explicit so the server skips the intent gate / cooldown. Fire-and-
      // forget — chat still works if it fails.
      if (variables?.askAi) {
        // item_id scopes the request to one stop (PlanIt: "find something cheaper than
        // this"); the server resolves and validates it, the client only names it.
        supabase.functions.invoke('coordination-ai-curator', {
          body: { trip_id: tripId, ask_ai: true, ...(variables.itemId ? { item_id: variables.itemId } : {}) },
        })
          .then(() => qc.invalidateQueries({ queryKey: ['tripMessages', tripId] }))
          .catch(() => {});
      }
    },
  });
}

// ---- outing chat: reactions, pins, read markers ------------------------------
export function useToggleReaction(tripId, userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, emoji, on }) => toggleTripReaction(messageId, userId, emoji, on),
    onSettled: () => qc.invalidateQueries({ queryKey: ['tripMessages', tripId] }),
  });
}
export function usePinMessage(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, pin }) => pinTripMessage(messageId, pin),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripMessages', tripId] }),
  });
}
export function useTripChatReads(tripId, enabled = true) {
  return useQuery({
    queryKey: ['tripChatReads', tripId ?? null],
    queryFn: () => fetchTripChatReads(tripId),
    enabled: !!tripId && enabled,
  });
}
export function useMarkChatRead(tripId, userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markTripChatRead(tripId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripChatReads', tripId] }),
  });
}

// Outing money. Realtime on trip_expenses refreshes ['tripExpenses', tripId].
export function useTripExpenses(tripId, enabled = true) {
  return useQuery({
    queryKey: ['tripExpenses', tripId ?? null],
    queryFn: async () => (await fetchTripExpenses(tripId)).map(normalizeExpense),
    enabled: !!tripId && enabled,
  });
}
export function useAddTripExpense(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => addTripExpense(tripId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripExpenses', tripId] }),
  });
}
export function useDeleteTripExpense(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteTripExpense(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tripExpenses', tripId] }),
  });
}
