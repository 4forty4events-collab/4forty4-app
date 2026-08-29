import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getSafetyContacts, createReport, getMyReports,
  blockUser, unblockUser, muteUser, unmuteUser,
  fetchRelationship, fetchHiddenPeople, fetchHiddenUserIds, reportUser,
} from './safetyRepository';

// React bindings for the safety repository.
export function useSafetyContacts(market, region) {
  return useQuery({
    queryKey: ['safetyContacts', market ?? null, region ?? null],
    queryFn: () => getSafetyContacts(market, { region }),
    enabled: !!market,
    staleTime: 60 * 60 * 1000, // essentially static per market — cache hard
  });
}

export function useMyReports(userId) {
  return useQuery({
    queryKey: ['myReports', userId ?? null],
    queryFn: () => getMyReports(userId),
    enabled: !!userId,
  });
}

export function useCreateReport(userId, market) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ target, reason, details }) => createReport(userId, target, { reason, details, market }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['myReports', userId ?? null] }),
  });
}

// ---- visibility: block / mute / restrict ------------------------------------

// Every query whose rows are authored by another person. Blocking or muting someone has
// to drop them out of ALL of these at once, or they linger in whichever surface happened
// to be cached — which reads, correctly, as the block not having worked.
//
// Kept as one exported list rather than inlined at each call site so a future feed can be
// added in one place instead of being quietly forgotten.
export const AUTHORED_CONTENT_KEYS = [
  'momentPosts', 'feedPosts', 'activeStories', 'activityFeed', 'activeTravelers',
  'conversations', 'dmThread', 'blueprints', 'publicTrips', 'livePulse',
  'reviews', 'questions', 'postComments', 'followList', 'followStats',
  'publicProfile', 'tripMessages', 'notifications', 'notifUnread',
  'searchPeople', 'suggestedExplorers', 'passport',
  'messageRequests', 'messageRequestCount', 'messagePermission',
  'pendingTags', 'postTagsBatch', 'taggablePeople',
];

// A single frozen empty set, reused as the placeholder. Building `new Set()` inline in
// the query options would hand back a NEW reference on every render, and since the feed
// hooks memoize on it (`useMemo(..., [q.data, hidden])`), every feed would re-filter and
// re-render on each pass while the query was still settling.
const EMPTY_HIDDEN = new Set();

function invalidateVisibility(qc) {
  qc.invalidateQueries({ queryKey: ['hiddenUserIds'] });
  qc.invalidateQueries({ queryKey: ['hiddenPeople'] });
  qc.invalidateQueries({ queryKey: ['relationship'] });
  AUTHORED_CONTENT_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

// The viewer's hidden set (blocks both ways + mutes), for client-side feed filtering.
//
// Long staleTime on purpose: this changes only when the viewer themselves blocks or
// mutes someone, and every mutation below invalidates it explicitly. Refetching it on a
// timer would be a request per feed load for data that almost never moves.
export function useHiddenUserIds(enabled = true) {
  return useQuery({
    queryKey: ['hiddenUserIds'],
    queryFn: fetchHiddenUserIds,
    enabled: !!enabled,
    staleTime: 10 * 60 * 1000,
    // An empty set is the correct fallback: failing open here shows the feed unfiltered,
    // but the RLS policies have already removed blocked authors server-side, so the only
    // thing a failure can leak through is a MUTE — a preference, not a safety boundary.
    placeholderData: EMPTY_HIDDEN,
    retry: false,
  });
}

export function useRelationship(targetId) {
  return useQuery({
    queryKey: ['relationship', targetId ?? null],
    queryFn: () => fetchRelationship(targetId),
    enabled: !!targetId,
    staleTime: 60 * 1000,
    retry: false,
  });
}

export function useHiddenPeople() {
  return useQuery({ queryKey: ['hiddenPeople'], queryFn: fetchHiddenPeople, retry: false });
}

export function useSetBlocked() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ targetId, blocked }) => (blocked ? blockUser(targetId) : unblockUser(targetId)),
    onSuccess: () => invalidateVisibility(qc),
  });
}

// mode: 'mute' | 'restrict' | null (null clears both)
export function useSetMuted() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ targetId, mode }) => (mode ? muteUser(targetId, mode) : unmuteUser(targetId)),
    onSuccess: () => invalidateVisibility(qc),
  });
}

export function useReportUser(market) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ targetId, reason, details, block = true }) =>
      reportUser(targetId, { reason, details, market, block }),
    onSuccess: () => { invalidateVisibility(qc); qc.invalidateQueries({ queryKey: ['myReports'] }); },
  });
}
