import { supabase, supabaseUrl, supabaseAnonKey } from '../supabase';

const KEYS = { CALLS_OFF: 'off', CALL_NOT_AVAILABLE: 'unavailable', CALL_NOT_YET: 'notYetX', VIDEO_LIMIT: 'videoLimit', CAMERAS_FULL: 'camerasFull', ALREADY_IN_CALL: 'already', TOO_MANY_CALLS: 'tooMany', CALL_LIMIT: 'limit', CALL_ENDED: 'over' };
const say = (key) => Object.assign(new Error(key), { i18nKey: `call.${key}` });
async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (!error) return data;
  const k = Object.keys(KEYS).find((x) => (error.message ?? '').includes(x));
  throw k ? say(KEYS[k]) : error;
}
async function edge(body) {
  const { data, error } = await supabase.functions.invoke('call-token', { body });
  if (error) throw say(error.context?.status === 429 ? 'tooMany' : 'connect');
  return data;
}

// False until the provider's keys, the migration and the owner's switch are all in place.
// Then: which conversations can call ('direct' | 'group' | 'outing'), and is video allowed?
export async function callsAvailable() {
  try { const r = await edge({ action: 'status' }); return r?.available === true ? { kinds: r.kinds ?? [], video: r.video === true, url: r.url ?? null } : false; } catch { return false; }
}
// Starts (or joins) a call and brings back its token, in one trip. A refusal carries words to
// show; anything else is the network, and asking again is safe. `callId` says what I'm now in.
export async function enterCall(body) {
  const { data, error } = await supabase.functions.invoke('call-token', { body });
  if (!error) return data;
  const status = error.context?.status; const d = await error.context?.json?.().catch(() => null);
  const key = status === 409 ? KEYS[d?.reason] ?? 'unavailable' : status === 429 ? 'tooMany' : status === 403 ? (d?.error === 'calls_off' ? 'off' : 'unavailable') : null;
  throw Object.assign(key ? say(key) : new Error('connect'), { callId: d?.callId ?? null });
}
export const markConnected = (id) => supabase.rpc('call_connected', { p_call: id }).then(() => {}, () => {});
export const logTiming = (p) => supabase.rpc('log_call_timing', { p }).then(() => {}, () => {}); // anonymous: see lib/calls/timing.js
export const startCall = (kind, target, video) => rpc('start_call', { p_kind: kind, p_target: target, p_video: video });
export const joinCall = (id, camera) => rpc('join_call', { p_call: id, p_camera: !!camera });
// The server grants each camera; syncRoom then tells the room.
export const setCamera = (id, on) => rpc('set_call_camera', { p_call: id, p_on: on });
export const canCall = async (otherId) => { try { return (await rpc('can_call', { p_other: otherId })) === true; } catch { return true; } }; // unsure: let the call itself say
export const declineCall = (id) => rpc('decline_call', { p_call: id });
export const leaveCall = (id) => rpc('leave_call', { p_call: id });
export const endCall = (id) => rpc('end_call', { p_call: id });
export const canEndCall = (id) => rpc('can_end_call', { p_call: id });
export const heartbeat = (id) => rpc('call_heartbeat', { p_call: id });
export const callToken = (id) => edge({ action: 'token', callId: id });
export const syncRoom = (id) => edge({ action: 'sync', callId: id }).catch(() => {});

// The tab is closing: a request that outlives the page, so the others see it at once.
export function leaveOnClose(id, accessToken) {
  try {
    fetch(`${supabaseUrl}/rest/v1/rpc/leave_call`, { method: 'POST', keepalive: true, headers: { apikey: supabaseAnonKey, authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ p_call: id }) });
  } catch { /* the server notices within a minute anyway */ }
}

// Remembered for ten minutes: a call refreshes itself often, and on a slow phone each lookup costs seconds.
const known = new Map();
async function names(ids) {
  const now = Date.now(); const ask = [...new Set(ids)].filter((id) => !(known.get(id)?.at > now - 600_000));
  if (ask.length) {
    const { data } = await supabase.from('public_profiles').select('id, full_name, avatar_url').in('id', ask);
    for (const p of data ?? []) known.set(p.id, { name: p.full_name, avatarUrl: p.avatar_url, at: now });
  }
  return known;
}

const SELECT = 'id, kind, trip_id, group_id, user_a, user_b, video, started_by, status, end_reason, started_at, ring_until, answered_at, connected_at, ended_at, group_chats(name), collaborative_trips(title), call_participants(user_id, state, joined_at, left_at)';
function shape(c, meId, people) {
  const other = c.kind === 'direct' ? (c.user_a === meId ? c.user_b : c.user_a) : null;
  const who = (id) => ({ id, name: people.get(id)?.name ?? null, avatarUrl: people.get(id)?.avatarUrl ?? null });
  return {
    id: c.id, kind: c.kind, tripId: c.trip_id, groupId: c.group_id, otherId: other, video: c.video, status: c.status, endReason: c.end_reason,
    startedAt: c.started_at, answeredAt: c.answered_at, connectedAt: c.connected_at, endedAt: c.ended_at, ringUntil: c.ring_until, mine: c.started_by === meId, starter: who(c.started_by),
    title: c.kind === 'direct' ? who(other).name : c.group_chats?.name ?? c.collaborative_trips?.title ?? null,
    avatarUrl: other ? who(other).avatarUrl : null,
    people: (c.call_participants ?? []).map((p) => ({ ...who(p.user_id), state: p.state, joinedAt: p.joined_at })),
    myState: c.call_participants?.find((p) => p.user_id === meId)?.state ?? null,
  };
}
async function load(q, meId) {
  const { data, error } = await q; if (error) throw error;
  const people = await names(data.flatMap((c) => [c.started_by, c.user_a, c.user_b, ...c.call_participants.map((p) => p.user_id)]).filter(Boolean));
  return data.map((c) => shape(c, meId, people));
}
export const fetchCall = async (id, meId) => (await load(supabase.from('calls').select(SELECT).eq('id', id), meId))[0] ?? null;
export const fetchLive = (meId) => load(supabase.from('calls').select(SELECT).neq('status', 'ended').order('started_at', { ascending: false }).limit(20), meId);
export const fetchHistory = (meId) => load(supabase.from('calls').select(SELECT).eq('status', 'ended').order('started_at', { ascending: false }).limit(60), meId);
