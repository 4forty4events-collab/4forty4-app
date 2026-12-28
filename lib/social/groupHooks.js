// React Query hooks for group conversations. Live through Realtime (per-subscriber topic),
// with a slow poll as the fallback, the same shape as 1:1 messages.
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { uniqueTopic } from '../realtime/topic';
import * as repo from './groupsRepository';
import { useUnreadMessageCount } from './hooks';

export function useGroupsAvailable(enabled = true) {
  return useQuery({ queryKey: ['groupsAvailable'], queryFn: repo.groupsAvailable, enabled, staleTime: 10 * 60_000, retry: false });
}

export function useMyGroups(meId) {
  const { data: available } = useGroupsAvailable(!!meId);
  const qc = useQueryClient();
  useEffect(() => {
    if (!meId || !available) return undefined;
    // RLS limits these events to groups the viewer belongs to.
    const ch = supabase.channel(uniqueTopic(`groups:${meId}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_messages' }, () => qc.invalidateQueries({ queryKey: ['myGroups', meId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [meId, available, qc]);
  return useQuery({ queryKey: ['myGroups', meId ?? null], queryFn: () => repo.fetchMyGroups(meId), enabled: !!meId && !!available, refetchInterval: 30_000 });
}

// Everything waiting in Messages: one-to-one and groups (not the ones they muted).
export function useAllUnread(meId) {
  const { data: direct = 0 } = useUnreadMessageCount(meId); const { data: groups = [] } = useMyGroups(meId);
  return direct + groups.reduce((n, g) => n + (g.muted ? 0 : g.unread ?? 0), 0);
}

export function useGroup(groupId) {
  // Polled while open: losing membership produces no event the removed person may receive,
  // so this is what turns their screen into "no longer exists, or you've left it".
  return useQuery({ queryKey: ['group', groupId], queryFn: () => repo.fetchGroup(groupId), enabled: !!groupId, refetchInterval: 8_000 });
}

export function useGroupMessages(groupId, meId) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!groupId || !meId) return undefined;
    const refetch = () => qc.invalidateQueries({ queryKey: ['groupMessages', groupId] });
    const ch = supabase.channel(uniqueTopic(`group:${groupId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${groupId}` }, refetch)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'group_messages', filter: `group_id=eq.${groupId}` }, refetch) // corrected
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'group_messages' }, refetch)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [groupId, meId, qc]);
  return useQuery({ queryKey: ['groupMessages', groupId], queryFn: () => repo.fetchGroupMessages(groupId, meId), enabled: !!groupId && !!meId, refetchInterval: 30_000 });
}

function useGroupMutation(fn, keys) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_d, vars) => Promise.all(keys(vars).map((k) => qc.invalidateQueries({ queryKey: k }))),
  });
}

export const useSendGroupMessage = () => useGroupMutation(repo.sendGroupMessage, (v) => [['groupMessages', v.groupId], ['myGroups']]);
export const useUnsendGroupMessage = () => useGroupMutation(({ id }) => repo.unsendGroupMessage(id), (v) => [['groupMessages', v.groupId], ['myGroups']]);
export const useCreateGroup = () => useGroupMutation(({ name, memberIds }) => repo.createGroup(name, memberIds), () => [['myGroups']]);
export const useAddGroupMembers = () => useGroupMutation(({ groupId, memberIds }) => repo.addGroupMembers(groupId, memberIds), (v) => [['group', v.groupId]]);
export const useRemoveGroupMember = () => useGroupMutation(({ groupId, userId }) => repo.removeGroupMember(groupId, userId), (v) => [['group', v.groupId]]);
export const useLeaveGroup = () => useGroupMutation(({ groupId }) => repo.leaveGroup(groupId), () => [['myGroups']]);
export const useRenameGroup = () => useGroupMutation(({ groupId, name }) => repo.renameGroup(groupId, name), (v) => [['group', v.groupId], ['myGroups']]);
export const useSetGroupRole = () => useGroupMutation(({ groupId, userId, role }) => repo.setGroupRole(groupId, userId, role), (v) => [['group', v.groupId]]);
export const useTransferGroupOwnership = () => useGroupMutation(({ groupId, userId }) => repo.transferGroupOwnership(groupId, userId), (v) => [['group', v.groupId], ['myGroups']]);
export const useSetGroupMuted = () => useGroupMutation(({ groupId, muted }) => repo.setGroupMuted(groupId, muted), (v) => [['myGroups'], ['group', v.groupId]]);
export const useMarkGroupRead = () => useGroupMutation(({ groupId }) => repo.markGroupRead(groupId), () => [['myGroups'], ['notifUnread']]);

export function useAddablePeople(meId, enabled = true) {
  return useQuery({ queryKey: ['addablePeople', meId ?? null], queryFn: () => repo.fetchAddablePeople(meId), enabled: !!meId && enabled, staleTime: 60_000 });
}
