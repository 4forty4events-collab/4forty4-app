import { supabase } from '../supabase';

// Message requests — the rung between "can message" and "refused".
//
// The ladder is decided SERVER-SIDE by message_permission(). The client asks once so it
// can render the right affordance; it is not the thing enforcing anything. Every write
// below goes through an RPC, and `message_requests` has no client write policy at all.

export const REQUEST_PREFS = ['everyone', 'shared', 'nobody'];

// { state: 'allowed' | 'request' | 'refused', reason, context }
//
// `reason` is deliberately coarse on the refused path: a block and an expired decline
// cooldown both come back as 'unavailable', because distinguishing them would tell the
// sender which one it was.
export async function fetchMessagePermission(userId) {
  if (!userId) return { state: 'refused', reason: 'self' };
  const { data, error } = await supabase.rpc('message_permission', { p_user: userId });
  if (error) throw error;
  return {
    state: data?.state ?? 'refused',
    reason: data?.reason ?? null,
    context: data?.context ?? null,
  };
}

export async function sendMessageRequest(userId, body) {
  const { data, error } = await supabase.rpc('send_message_request', {
    p_user: userId, p_body: body,
  });
  if (error) throw error;
  return data;
}

export async function respondToMessageRequest(senderId, accept) {
  const { data, error } = await supabase.rpc('respond_to_message_request', {
    p_sender: senderId, p_accept: !!accept,
  });
  if (error) throw error;
  return data;
}

export async function fetchMessageRequests() {
  const { data, error } = await supabase.rpc('my_message_requests');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    senderId: r.sender_id,
    name: r.sender_name ?? null,
    avatarUrl: r.sender_avatar ?? null,
    trustTier: r.sender_trust ?? 'standard',
    body: r.body,
    // Traceable to a real row — a shared outing, the same venue, an existing follow — or
    // null. Never a generic "you may know each other".
    context: r.context ?? null,
    createdAt: r.created_at,
  }));
}

// The badge. Backed by the same function the list is, so the two cannot disagree.
export async function fetchMessageRequestCount() {
  const { data, error } = await supabase.rpc('message_request_count');
  if (error) throw error;
  return Number(data) || 0;
}
