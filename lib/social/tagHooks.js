import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchTaggablePeople, tagPerson, respondToTag, untagSelf, cancelTag,
  fetchMyPendingTags, fetchPostTaggedPeople, fetchTagsForPosts,
} from './tagsRepository';
import {
  fetchMessagePermission, sendMessageRequest, respondToMessageRequest,
  fetchMessageRequests, fetchMessageRequestCount,
} from './requestsRepository';

// One frozen empty Map as the placeholder. A fresh `new Map()` per render would be a new
// reference each time and defeat the memoization in every consumer.
const EMPTY_TAG_MAP = new Map();

// React bindings for post tagging. Kept in their own module rather than appended to
// lib/social/hooks.js, which is already the largest hook file in the project and would
// become harder to navigate for no benefit.

// Every mutation touches the same three views of the same fact, so they invalidate
// together: the candidate list for the post, the accepted-people list on the card, and
// the viewer's pending-requests inbox (plus the bell, which counts tag_request rows).
function invalidateTags(qc, postId) {
  qc.invalidateQueries({ queryKey: ['taggablePeople', postId] });
  qc.invalidateQueries({ queryKey: ['postTagged', postId] });
  qc.invalidateQueries({ queryKey: ['pendingTags'] });
  qc.invalidateQueries({ queryKey: ['notifications'] });
  qc.invalidateQueries({ queryKey: ['notifUnread'] });
}

export function useTaggablePeople(postId, enabled = true) {
  return useQuery({
    queryKey: ['taggablePeople', postId ?? null],
    queryFn: () => fetchTaggablePeople(postId),
    enabled: !!enabled && !!postId,
    staleTime: 30_000,
    retry: false,
  });
}

// Accepted tags for a post card. `retry: false` and a soft failure: tags are additive, so
// a card must still render its photo and caption if this call fails or the RPC is not
// deployed yet.
export function usePostTaggedPeople(postId, enabled = true) {
  return useQuery({
    queryKey: ['postTagged', postId ?? null],
    queryFn: () => fetchPostTaggedPeople(postId),
    enabled: !!enabled && !!postId,
    staleTime: 60_000,
    retry: false,
  });
}

export function usePendingTags(enabled = true) {
  return useQuery({
    queryKey: ['pendingTags'],
    queryFn: fetchMyPendingTags,
    enabled: !!enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useTagPerson(postId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, photoIndex = null }) => tagPerson(postId, userId, photoIndex),
    onSuccess: () => invalidateTags(qc, postId),
  });
}

export function useRespondToTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, accept }) => respondToTag(postId, accept),
    onSuccess: (_d, v) => invalidateTags(qc, v.postId),
  });
}

export function useUntagSelf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ postId }) => untagSelf(postId),
    onSuccess: (_d, v) => invalidateTags(qc, v.postId),
  });
}

export function useCancelTag(postId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId }) => cancelTag(postId, userId),
    onSuccess: () => invalidateTags(qc, postId),
  });
}

// Accepted tags for a page of feed posts, in one request.
//
// Keyed on the sorted id list so a re-ranked feed with the same members is a cache hit.
// Fails soft to an empty Map: tags are additive, and a feed must render without them.
export function useTagsForPosts(postIds, enabled = true) {
  const ids = Array.from(new Set((postIds ?? []).filter(Boolean))).sort();
  return useQuery({
    queryKey: ['postTagsBatch', ids.join(',')],
    queryFn: () => fetchTagsForPosts(ids),
    enabled: !!enabled && ids.length > 0,
    staleTime: 60_000,
    placeholderData: EMPTY_TAG_MAP,
    retry: false,
  });
}

// ---- message requests -------------------------------------------------------
// Colocated with tags because both are the same shape of thing: a consent inbox with a
// badge that must never disagree with its list.

// The permission ladder for one person. Short staleTime: accepting a request or being
// blocked changes the answer, and a stale 'allowed' would render a composer that then
// fails on send.
export function useMessagePermission(userId, enabled = true) {
  return useQuery({
    queryKey: ['messagePermission', userId ?? null],
    queryFn: () => fetchMessagePermission(userId),
    enabled: !!enabled && !!userId,
    staleTime: 30_000,
    retry: false,
  });
}

export function useMessageRequests(enabled = true) {
  return useQuery({
    queryKey: ['messageRequests'],
    queryFn: fetchMessageRequests,
    enabled: !!enabled,
    staleTime: 30_000,
    retry: false,
  });
}

// The badge. Same server function as the list, so it cannot drift — this is the shape the
// notification badge should have had.
export function useMessageRequestCount(enabled = true) {
  return useQuery({
    queryKey: ['messageRequestCount'],
    queryFn: fetchMessageRequestCount,
    enabled: !!enabled,
    staleTime: 30_000,
    refetchInterval: 120_000,
    retry: false,
  });
}

function invalidateRequests(qc) {
  qc.invalidateQueries({ queryKey: ['messageRequests'] });
  qc.invalidateQueries({ queryKey: ['messageRequestCount'] });
  qc.invalidateQueries({ queryKey: ['messagePermission'] });
  qc.invalidateQueries({ queryKey: ['conversations'] });
  qc.invalidateQueries({ queryKey: ['notifications'] });
  qc.invalidateQueries({ queryKey: ['notifUnread'] });
}

export function useSendMessageRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }) => sendMessageRequest(userId, body),
    onSuccess: () => invalidateRequests(qc),
  });
}

export function useRespondToMessageRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ senderId, accept }) => respondToMessageRequest(senderId, accept),
    // An accept becomes a real thread, so the DM list and thread must both refresh.
    onSuccess: (_d, v) => {
      invalidateRequests(qc);
      qc.invalidateQueries({ queryKey: ['dmThread'] });
    },
  });
}
