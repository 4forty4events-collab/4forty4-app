import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  followUser, unfollowUser, getFollowingIds, getFollowStats, getActivityFeed, getFollowList, getPublicProfile,
  fetchActiveTravelers, searchPeople, fetchSuggestedExplorers,
} from './socialRepository';
import {
  fetchMomentPosts, createPost, deletePost, fetchLivePulse,
  fetchPostComments, addPostComment, deletePostComment,
} from './postsRepository';
import { fetchActiveStories, createStory } from './storiesRepository';
import { fetchPassport } from './passportRepository';
import { fetchThread, sendMessage, markThreadRead, fetchConversations, deleteMessage, fetchSharedCards, unreadMessageCount } from './messagesRepository';
import { supabase } from '../supabase';
import { uniqueTopic } from '../realtime/topic';
import { useHiddenUserIds } from '../safety/hooks';
import {
  filterHidden, filterHiddenStories, filterHiddenConversations, filterHiddenActivity,
} from '../safety/visibility';

// Muted authors are removed HERE, after the query, rather than in the SQL.
//
// Blocks are already gone by this point — the RLS policies drop a blocked author's rows
// before they ever reach the client (see 20260829120000_safety_visibility.sql). What is
// left to do is mutes, which are deliberately not enforced in RLS: a mute should empty
// someone out of your feed without making their profile unopenable.
//
// Filtering the cached array instead of adding a `.not.in(...)` to each query means one
// small request for the hidden set instead of a growing NOT IN list on every feed page,
// and it keeps working when the ranker merges several sources into one list.

// User moments (real posts) for the Feed, per market.
export function useMomentPosts(market) {
  const { data: hidden } = useHiddenUserIds();
  const q = useQuery({
    queryKey: ['momentPosts', market],
    queryFn: () => fetchMomentPosts({ market }),
    enabled: !!market,
    staleTime: 20_000,
  });
  const data = useMemo(() => filterHidden(q.data, hidden), [q.data, hidden]);
  return { ...q, data };
}

export function useCreatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createPost,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['momentPosts'] });
      qc.invalidateQueries({ queryKey: ['livePulse'] }); // a live post changes the city's count
      qc.invalidateQueries({ queryKey: ['passport'] });  // a verified one changes the passport
    },
  });
}

// The Passport for any user — also how the viewer learns their own unlock state
// (Explorer Chat / groups / meetups), since the ladder lives in the same RPC.
//
// retry:false because both this and the pulse below are ADDITIVE panels: if the RPC
// isn't there yet, the component renders nothing and the screen around it still works.
// Retrying three times would only produce three identical console errors on a screen
// that is already behaving correctly.
export function usePassport(userId) {
  return useQuery({
    queryKey: ['passport', userId ?? null],
    queryFn: () => fetchPassport(userId),
    enabled: !!userId,
    staleTime: 60_000,
    retry: false,
  });
}

// "Live Around You" — refetches on a short interval because the whole promise of the
// panel is that the number is current. Only while the screen is focused: a background
// poll on a feed nobody is looking at is just battery.
export function useLivePulse({ market, coords } = {}) {
  return useQuery({
    queryKey: ['livePulse', market ?? null, coords ? `${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}` : null],
    queryFn: () => fetchLivePulse({ market, coords }),
    enabled: !!market,
    staleTime: 60_000,
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deletePost,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['momentPosts'] }),
  });
}

export function usePostComments(postId) {
  return useQuery({
    queryKey: ['postComments', postId],
    queryFn: () => fetchPostComments(postId),
    enabled: !!postId,
    staleTime: 15_000,
  });
}

export function useAddComment(postId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, body }) => addPostComment(userId, postId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['postComments', postId] });
      qc.invalidateQueries({ queryKey: ['momentPosts'] }); // comment_count changed
    },
  });
}

export function useDeleteComment(postId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commentId) => deletePostComment(commentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['postComments', postId] });
      qc.invalidateQueries({ queryKey: ['momentPosts'] });
    },
  });
}

// Active (non-expired) stories for the tray, grouped per author. Excludes the
// viewer's own (they see "Your story" separately). Short staleTime so a freshly
// posted story shows up on the next open.
export function useActiveStories(market, viewerId) {
  const { data: hidden } = useHiddenUserIds();
  const q = useQuery({
    queryKey: ['activeStories', market ?? null, viewerId ?? null],
    queryFn: () => fetchActiveStories({ market, excludeUserId: viewerId }),
    enabled: !!market,
    staleTime: 30_000,
  });
  // A story group IS an author, so a muted person's whole ring leaves the tray.
  const data = useMemo(() => filterHiddenStories(q.data, hidden), [q.data, hidden]);
  return { ...q, data };
}

// Post an ephemeral story (writes to `stories`, NOT `posts`), then refresh the tray.
export function useCreateStory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createStory,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activeStories'] }),
  });
}

// The viewer's list of 1:1 conversations (DMs list), live: a Realtime subscription
// refetches it when a message to or from the viewer is inserted, so a brand-new
// conversation appears at once instead of on the next poll (which also pauses in a
// background tab). Realtime applies the table's SELECT policy, so only the viewer's own
// rows arrive. A DELETE event carries only the row id: refetch when it is the last
// message of a listed conversation. After a dropped socket rejoins, refetch once to catch
// what was missed. The poll stays as the safety net.
export function useConversations(meId) {
  const { data: hidden } = useHiddenUserIds(!!meId);
  const qc = useQueryClient();
  // realtime-js hands back the existing channel for a repeated topic, so two mounted
  // users of this hook (inbox + share sheet) would share one, and the first to unmount
  // would remove it for both. Each instance gets its own topic.
  const instance = useRef(Math.random().toString(36).slice(2, 10)).current;
  useEffect(() => {
    if (!meId) return undefined;
    const refetch = () => qc.invalidateQueries({ queryKey: ['conversations', meId] });
    let joinedOnce = false;
    const channel = supabase
      .channel(`dm-inbox:${meId}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, refetch)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `sender_id=eq.${meId}` }, refetch)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, refetch) // corrected
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'direct_messages' }, (p) => {
        const list = qc.getQueryData(['conversations', meId]);
        if (p.old?.id && Array.isArray(list) && list.some((c) => c.lastId === p.old.id)) refetch();
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        if (joinedOnce) refetch();
        joinedOnce = true;
      });
    return () => { supabase.removeChannel(channel); };
  }, [meId, qc, instance]);
  const q = useQuery({
    queryKey: ['conversations', meId ?? null],
    queryFn: () => fetchConversations(meId),
    enabled: !!meId,
    refetchInterval: 15000,
  });
  const data = useMemo(() => filterHiddenConversations(q.data, hidden), [q.data, hidden]);
  return { ...q, data };
}

// Unread direct messages, for the Messages badges (desktop menu, Discover and Feed
// headers). Live: a message to the viewer bumps it at once; reading a thread clears it via
// useMarkThreadRead. A poll covers what Realtime can't attribute (an unsend by the sender).
export function useUnreadMessageCount(meId) {
  const { data: hidden } = useHiddenUserIds(!!meId);
  const qc = useQueryClient();
  const instance = useRef(Math.random().toString(36).slice(2, 10)).current;
  useEffect(() => {
    if (!meId) return undefined;
    const channel = supabase
      .channel(`dm-unread:${meId}:${instance}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` },
        () => qc.invalidateQueries({ queryKey: ['dmUnread', meId] }))
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [meId, qc, instance]);
  return useQuery({
    queryKey: ['dmUnread', meId ?? null, hidden ? [...hidden].sort().join(',') : ''],
    queryFn: () => unreadMessageCount(meId, hidden),
    enabled: !!meId,
    refetchInterval: 60_000,
    staleTime: 15_000,
  });
}

// A 1:1 DM thread, live: a Realtime subscription refetches the thread when a message in
// it arrives, is read or is unsent. Realtime applies the table's SELECT policy, so this
// channel only ever carries the viewer's own conversations. A slow poll stays as the
// fallback for a dropped socket. Marking-read is a separate call the screen fires on focus.
export function useThread(meId, otherId) {
  const qc = useQueryClient();
  const key = ['dmThread', meId ?? null, otherId ?? null];
  useEffect(() => {
    if (!meId || !otherId) return undefined;
    const refetch = () => qc.invalidateQueries({ queryKey: ['dmThread', meId, otherId] });
    const involves = (row) => row && ((row.sender_id === otherId && row.recipient_id === meId) || (row.sender_id === meId && row.recipient_id === otherId));
    const channel = supabase
      .channel(uniqueTopic(`dm:${meId}:${otherId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, (p) => { if (involves(p.new)) refetch(); })
      // My own messages written elsewhere: another device, or an accepted message request
      // (the server inserts the held message on the recipient's accept).
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `sender_id=eq.${meId}` }, (p) => { if (involves(p.new)) refetch(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: `sender_id=eq.${meId}` }, (p) => { if (involves(p.new)) refetch(); })
      // They corrected something they wrote.
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, (p) => { if (involves(p.new)) refetch(); })
      // A DELETE event carries only the row id, so it can't be matched to a thread: refetch
      // only if that id is a message we are showing.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'direct_messages' }, (p) => {
        const shown = qc.getQueryData(['dmThread', meId, otherId]);
        if (p.old?.id && Array.isArray(shown) && shown.some((m) => m.id === p.old.id)) refetch();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [meId, otherId, qc]);
  return useQuery({
    queryKey: key,
    queryFn: () => fetchThread(meId, otherId),
    enabled: !!meId && !!otherId,
    refetchInterval: 30000,
  });
}

export function useSendMessage(meId, otherId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, storyId, postId, venueId, eventId, replyTo }) => sendMessage({ senderId: meId, recipientId: otherId, body, storyId, postId, venueId, eventId, replyTo }),
    // Finished once the thread holds the stored message, so it never blinks out in between.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['conversations', meId ?? null] });
      return qc.invalidateQueries({ queryKey: ['dmThread', meId ?? null, otherId ?? null] });
    },
  });
}

// Share a place or event into an existing conversation (picked from the share sheet, so
// the recipient varies per call).
export function useShareToConversation(meId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ otherId, body, venueId, eventId }) => sendMessage({ senderId: meId, recipientId: otherId, body, venueId, eventId }),
    onSuccess: (_d, { otherId }) => {
      qc.invalidateQueries({ queryKey: ['dmThread', meId ?? null, otherId ?? null] });
      qc.invalidateQueries({ queryKey: ['conversations', meId ?? null] });
    },
  });
}

export function useDeleteMessage(meId, otherId) {
  const qc = useQueryClient();
  const key = ['dmThread', meId ?? null, otherId ?? null];
  return useMutation({
    mutationFn: (messageId) => deleteMessage(messageId),
    // The bubble leaves at once; if the server refuses, it comes back.
    onMutate: async (messageId) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData(key);
      if (Array.isArray(prev)) qc.setQueryData(key, prev.filter((m) => m.id !== messageId));
      return { prev };
    },
    onError: (_e, _id, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['conversations', meId ?? null] });
    },
  });
}

// Cards for the places/events shared in a thread, keyed 'venue:<id>' / 'event:<id>'.
export function useSharedCards(messages) {
  const venueIds = (messages ?? []).map((m) => m.venueId).filter(Boolean);
  const eventIds = (messages ?? []).map((m) => m.eventId).filter(Boolean);
  return useQuery({
    queryKey: ['dmSharedCards', [...new Set(venueIds)].sort().join(','), [...new Set(eventIds)].sort().join(',')],
    queryFn: () => fetchSharedCards({ venueIds, eventIds }),
    enabled: venueIds.length + eventIds.length > 0,
    staleTime: 5 * 60_000,
  });
}

// Refreshes the inbox afterwards so the unread badge clears as soon as the thread is read.
export function useMarkThreadRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ meId, otherId }) => markThreadRead(meId, otherId),
    onSuccess: (_d, { meId }) => {
      qc.invalidateQueries({ queryKey: ['conversations', meId ?? null] });
      qc.invalidateQueries({ queryKey: ['dmUnread', meId ?? null] });
      qc.invalidateQueries({ queryKey: ['notifUnread'] });
    },
  });
}

export function useFollowStats(userId) {
  return useQuery({
    queryKey: ['followStats', userId ?? null],
    queryFn: () => getFollowStats(userId),
    enabled: !!userId,
    staleTime: 20_000,
  });
}

export function usePublicProfile(userId) {
  return useQuery({
    queryKey: ['publicProfile', userId ?? null],
    queryFn: () => getPublicProfile(userId),
    enabled: !!userId,
    staleTime: 60_000,
  });
}

export function useFollowList(userId, mode) {
  return useQuery({
    queryKey: ['followList', userId ?? null, mode],
    queryFn: () => getFollowList(userId, mode),
    enabled: !!userId && !!mode,
    staleTime: 20_000,
  });
}

// Follow / unfollow, optimistic-friendly: invalidates the target's stats and the
// viewer's activity feed (a new follow surfaces there).
export function useFollowingIds(userId) {
  return useQuery({ queryKey: ['followingIds', userId ?? null], queryFn: async () => new Set(await getFollowingIds(userId)), enabled: !!userId, staleTime: 60_000 });
}

export function useToggleFollow(viewerId) {
  const qc = useQueryClient();
  // Every button for that person changes at once, and changes back if the server refuses.
  const show = ({ targetId, follow }) => {
    qc.setQueryData(['followingIds', viewerId ?? null], (old) => { if (!old) return old; const s = new Set(old); if (follow) s.add(targetId); else s.delete(targetId); return s; });
    qc.setQueryData(['followStats', targetId], (old) => (old && old.isFollowing !== follow ? { ...old, isFollowing: follow, followers: Math.max(0, old.followers + (follow ? 1 : -1)) } : old));
  };
  return useMutation({
    networkMode: 'always',
    onMutate: show,
    onError: (_e, v) => show({ ...v, follow: !v.follow }),
    mutationFn: async ({ targetId, follow }) => {
      if (follow) await followUser(viewerId, targetId);
      else await unfollowUser(viewerId, targetId);
      return { targetId, follow };
    },
    onSuccess: ({ targetId }) => {
      qc.invalidateQueries({ queryKey: ['followStats', targetId] });
      qc.invalidateQueries({ queryKey: ['followStats', viewerId] });
      qc.invalidateQueries({ queryKey: ['followingIds'] });
      qc.invalidateQueries({ queryKey: ['followList'] });
      qc.invalidateQueries({ queryKey: ['activityFeed'] });
    },
  });
}

// Recently-active travelers in the market — powers the Discover "Travelers Nearby" row.
export function useActiveTravelers(market, viewerId, enabled = true) {
  const { data: hidden } = useHiddenUserIds();
  const q = useQuery({
    queryKey: ['activeTravelers', market ?? null, viewerId ?? null],
    queryFn: () => fetchActiveTravelers(market, viewerId),
    enabled: !!market && enabled,
    staleTime: 30_000,
  });
  // These rows are bare profiles: the id IS the author.
  const data = useMemo(() => filterHidden(q.data, hidden, (r) => r?.id ?? null), [q.data, hidden]);
  return { ...q, data };
}

export function useActivityFeed(enabled = true) {
  const { data: hidden } = useHiddenUserIds(enabled);
  const q = useInfiniteQuery({
    queryKey: ['activityFeed'],
    queryFn: ({ pageParam }) => getActivityFeed({ before: pageParam ?? null }),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: 15_000,
  });
  // Filter inside each page so the keyset cursor (the last row's timestamp) still
  // refers to a real row — dropping rows from a flattened list would break paging.
  const data = useMemo(() => {
    if (!q.data || !hidden || hidden.size === 0) return q.data;
    return { ...q.data, pages: q.data.pages.map((pg) => ({ ...pg, rows: filterHiddenActivity(pg.rows, hidden) })) };
  }, [q.data, hidden]);
  return { ...q, data };
}


// ---- the visibility graph ---------------------------------------------------

// People search. Debouncing is the caller's job (SearchScreen already debounces its term
// for venue/event search); this only guards the pointless sub-2-character request.
export function useSearchPeople(query, enabled = true) {
  const q = (query ?? '').trim();
  return useQuery({
    queryKey: ['searchPeople', q],
    queryFn: () => searchPeople(q),
    enabled: !!enabled && q.length >= 2,
    staleTime: 30_000,
    retry: false,
  });
}

// "People you may want to explore with" — reason-carrying suggestions.
//
// No client-side hidden-set filter here, unlike the feeds: suggested_explorers() already
// excludes blocks, mutes, private profiles and people you follow, server-side, in the
// query that builds the list. Filtering again here would be duplicating a rule that has
// to live on the server anyway.
export function useSuggestedExplorers(market, enabled = true) {
  return useQuery({
    queryKey: ['suggestedExplorers', market ?? null],
    queryFn: () => fetchSuggestedExplorers(market),
    enabled: !!enabled && !!market,
    staleTime: 5 * 60_000,
    retry: false,
  });
}
