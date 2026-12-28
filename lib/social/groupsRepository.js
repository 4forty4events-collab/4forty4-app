// Group conversations (migration 20261225180000_group_conversations.sql).
// Reads go through RLS (members only); every change is an RPC that re-checks permissions
// server-side. Until the migration is applied, groupsAvailable() is false and the UI shows
// nothing about groups.
import { supabase } from '../supabase';

const MISSING = new Set(['42P01', 'PGRST205', 'PGRST202']);

export async function groupsAvailable() {
  // A plain one-row read: a HEAD request to a missing table comes back without an error.
  const { error, status } = await supabase.from('group_members').select('group_id').limit(1);
  if (!error && status !== 404) return true;
  if (status === 404) return false;
  if (MISSING.has(error.code) || /does not exist|schema cache/i.test(error.message ?? '')) return false;
  throw error;
}

// The viewer's groups, newest activity first, with an unread count from last_read_at.
export async function fetchMyGroups(meId) {
  if (!meId) return [];
  const { data: mine, error } = await supabase
    .from('group_members').select('group_id, role, muted, last_read_at, group_chats(id, name, last_message_at, created_at)')
    .eq('user_id', meId);
  if (error) throw error;
  const groups = (mine ?? []).filter((m) => m.group_chats);
  if (!groups.length) return [];
  const ids = groups.map((g) => g.group_id);
  const { data: msgs, error: e2 } = await supabase
    .from('group_messages').select('id, group_id, sender_id, body, created_at')
    .in('group_id', ids).order('created_at', { ascending: false }).limit(400);
  if (e2) throw e2;
  const byGroup = new Map();
  for (const m of msgs ?? []) { if (!byGroup.has(m.group_id)) byGroup.set(m.group_id, []); byGroup.get(m.group_id).push(m); }
  return groups.map((g) => {
    const list = byGroup.get(g.group_id) ?? [];
    const last = list[0] ?? null;
    const unread = list.filter((m) => m.sender_id !== meId && m.created_at > g.last_read_at).length;
    return {
      id: g.group_id, name: g.group_chats.name, role: g.role, muted: g.muted,
      lastBody: last?.body ?? null, lastAt: last?.created_at ?? g.group_chats.created_at, lastSenderId: last?.sender_id ?? null,
      unread,
    };
  }).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
}

export async function fetchGroup(groupId) {
  const { data: g, error } = await supabase.from('group_chats').select('id, name, created_by, created_at').eq('id', groupId).maybeSingle();
  if (error) throw error;
  if (!g) return null;
  const { data: members, error: e2 } = await supabase.from('group_members').select('user_id, role, joined_at, muted').eq('group_id', groupId);
  if (e2) throw e2;
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length
    ? await supabase.from('public_profiles').select('id, full_name, avatar_url').in('id', ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  return {
    ...g,
    members: (members ?? []).map((m) => ({ ...m, name: byId.get(m.user_id)?.full_name ?? null, avatarUrl: byId.get(m.user_id)?.avatar_url ?? null }))
      .sort((a, b) => ({ owner: 0, admin: 1, member: 2 }[a.role] - { owner: 0, admin: 1, member: 2 }[b.role]) || String(a.joined_at).localeCompare(String(b.joined_at))),
  };
}

export async function fetchGroupMessages(groupId, meId, limit = 200) {
  const { data, error } = await supabase.from('group_messages')
    .select('*')
    .eq('group_id', groupId).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).reverse().map((m) => ({ id: m.id, senderId: m.sender_id, body: m.body, createdAt: m.created_at, mine: m.sender_id === meId, venueId: m.venue_id, eventId: m.event_id, voiceId: m.voice_note_id ?? null,
    photoId: m.photo_id ?? null, tripId: m.trip_id ?? null, tripToken: m.trip_token ?? null, replyTo: m.reply_to ?? null, editedAt: m.edited_at ?? null }));
}

export async function sendGroupMessage({ groupId, senderId, body, replyTo }) {
  const { error } = await supabase.from('group_messages').insert({ group_id: groupId, sender_id: senderId, body, ...(replyTo ? { reply_to: replyTo } : {}) });
  if (error) throw error;
}

export async function unsendGroupMessage(id) {
  const { error } = await supabase.from('group_messages').delete().eq('id', id);
  if (error) throw error;
}

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
};
export const createGroup = (name, memberIds) => rpc('create_group', { p_name: name, p_members: memberIds });
export const addGroupMembers = (groupId, memberIds) => rpc('add_group_members', { p_group: groupId, p_members: memberIds });
export const removeGroupMember = (groupId, userId) => rpc('remove_group_member', { p_group: groupId, p_user: userId });
export const leaveGroup = (groupId) => rpc('leave_group', { p_group: groupId });
export const renameGroup = (groupId, name) => rpc('rename_group', { p_group: groupId, p_name: name });
export const setGroupRole = (groupId, userId, role) => rpc('set_group_role', { p_group: groupId, p_user: userId, p_role: role });
export const transferGroupOwnership = (groupId, userId) => rpc('transfer_group_ownership', { p_group: groupId, p_user: userId });
export const markGroupRead = (groupId) => rpc('mark_group_read', { p_group: groupId });
export const setGroupMuted = (groupId, muted) => rpc('set_group_muted', { p_group: groupId, p_muted: muted });

// People the viewer can add: follows in either direction and existing conversations. The
// server re-checks every one (can_add_to_group); this list only decides what to offer.
export async function fetchAddablePeople(meId) {
  if (!meId) return [];
  const [{ data: f1 }, { data: f2 }, { data: dms }] = await Promise.all([
    supabase.from('follows').select('following_id').eq('follower_id', meId),
    supabase.from('follows').select('follower_id').eq('following_id', meId),
    supabase.from('direct_messages').select('sender_id, recipient_id').or(`sender_id.eq.${meId},recipient_id.eq.${meId}`).limit(500),
  ]);
  const ids = new Set();
  (f1 ?? []).forEach((r) => ids.add(r.following_id));
  (f2 ?? []).forEach((r) => ids.add(r.follower_id));
  (dms ?? []).forEach((r) => ids.add(r.sender_id === meId ? r.recipient_id : r.sender_id));
  ids.delete(meId);
  if (!ids.size) return [];
  const { data } = await supabase.from('public_profiles').select('id, full_name, avatar_url').in('id', [...ids]);
  return (data ?? []).filter((p) => p.full_name).sort((a, b) => a.full_name.localeCompare(b.full_name));
}
