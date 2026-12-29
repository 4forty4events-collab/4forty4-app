import { streetAddress } from '../format';
import { supabase } from '../supabase';
import { intlLocale } from '../i18n/intl';

// Lightweight 1:1 direct messages. A "thread" is every message between the viewer and
// one other user — there's no conversations table (kept intentionally simple). RLS
// scopes reads to participants; the recipient marks messages read.

// Both directions between the two users, oldest -> newest (chat order).
export async function fetchThread(meId, otherId) {
  const { data, error } = await supabase
    .from('direct_messages')
    .select('*')
    .or(`and(sender_id.eq.${meId},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${meId})`)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((m) => ({
    id: m.id,
    senderId: m.sender_id,
    recipientId: m.recipient_id,
    body: m.body,
    storyId: m.story_id ?? null,
    postId: m.post_id ?? null,   // the experience this conversation started from
    venueId: m.venue_id ?? null, // a place shared into the conversation
    eventId: m.event_id ?? null, // an event shared into the conversation
    voiceId: m.voice_note_id ?? null,
    photoId: m.photo_id ?? null, // private, like a voice note
    tripId: m.trip_id ?? null,   // an outing sent as a card, with its invite when it is private
    tripToken: m.trip_token ?? null,
    replyTo: m.reply_to ?? null,
    editedAt: m.edited_at ?? null,
    createdAt: m.created_at,
    readAt: m.read_at ?? null,
    mine: m.sender_id === meId,
  }));
}

// Send a message. `storyId` / `postId` carry the ORIGIN — the experience the
// conversation started from. That isn't decoration: enforce_explorer_chat lets a
// contextual opener through unconditionally, while a cold DM to someone you've never
// spoken to requires earned explorer status and is rejected server-side (42501).
//
// `venueId` / `eventId` attach a catalogue place or event. They are NOT an origin: the
// server gate ignores them, so sharing a place never opens a conversation with a stranger.
export async function sendMessage({ senderId, recipientId, body, storyId, postId, venueId, eventId, replyTo }) {
  const row = {
    sender_id: senderId,
    recipient_id: recipientId,
    body: body.trim(),
    story_id: storyId ?? null,
    post_id: postId ?? null,
  };
  // Only sent when present, so a plain message is the same insert it always was.
  if (venueId) row.venue_id = venueId;
  if (eventId) row.event_id = eventId;
  if (replyTo) row.reply_to = replyTo;
  const { data, error } = await supabase.from('direct_messages').insert(row).select('id').single();
  if (error) throw error;
  return data;
}

async function profilesByIds(ids) {
  const uniq = Array.from(new Set((ids ?? []).filter(Boolean)));
  if (!uniq.length) return new Map();
  const { data, error } = await supabase.from('public_profiles').select('id, full_name, avatar_url').in('id', uniq);
  if (error) throw error;
  const m = new Map();
  (data ?? []).forEach((p) => m.set(p.id, { id: p.id, name: p.full_name ?? null, avatarUrl: p.avatar_url ?? null }));
  return m;
}

// The viewer's 1:1 conversations, most-recent first. Grouped client-side from recent
// messages (there's no conversations table). Rows arrive newest-first, so the first
// time a partner is seen is their latest message. unread = messages the viewer
// received from that partner and hasn't read.
export async function fetchConversations(meId) {
  if (!meId) return [];
  const { data, error } = await supabase
    .from('direct_messages')
    .select('id, sender_id, recipient_id, body, created_at, read_at')
    .or(`sender_id.eq.${meId},recipient_id.eq.${meId}`)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  const rows = data ?? [];
  const byPartner = new Map();
  for (const m of rows) {
    const other = m.sender_id === meId ? m.recipient_id : m.sender_id;
    if (!byPartner.has(other)) {
      byPartner.set(other, { otherId: other, lastId: m.id, lastBody: m.body, lastAt: m.created_at, lastMine: m.sender_id === meId, unread: 0 });
    }
    if (m.recipient_id === meId && !m.read_at) byPartner.get(other).unread += 1;
  }
  const list = [...byPartner.values()];
  const profiles = await profilesByIds(list.map((c) => c.otherId));
  return list.map((c) => {
    const p = profiles.get(c.otherId);
    return { ...c, name: p?.name ?? null, avatarUrl: p?.avatarUrl ?? null };
  });
}

// How many messages the viewer has received and not read, leaving out people they have
// muted (blocked senders are already removed by RLS). Counted server-side.
export async function unreadMessageCount(meId, hiddenIds) {
  if (!meId) return 0;
  const hidden = Array.from(hiddenIds ?? []);
  let q = supabase.from('direct_messages').select('id', { count: 'exact', head: true })
    .eq('recipient_id', meId).is('read_at', null);
  if (hidden.length) q = q.not('sender_id', 'in', `(${hidden.join(',')})`);
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

// Mark every unread message the viewer received from `otherId` as read.
export async function markThreadRead(meId, otherId) {
  const { error } = await supabase
    .from('direct_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', meId).eq('sender_id', otherId).is('read_at', null);
  if (error) throw error;
}

// Unsend: the sender deletes their own message. RLS ("dm sender delete") refuses anyone
// else, so a delete that matched nothing means it wasn't ours to remove.
export async function deleteMessage(messageId) {
  const { data, error } = await supabase.from('direct_messages').delete().eq('id', messageId).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('not_deleted');
}

// Minimal cards for places/events shared in a thread: one query per kind, readable by
// anyone (public catalogue), so the recipient sees the same card the sender picked.
export async function fetchSharedCards({ venueIds = [], eventIds = [] }) {
  const out = new Map();
  const vs = Array.from(new Set(venueIds.filter(Boolean)));
  const es = Array.from(new Set(eventIds.filter(Boolean)));
  if (vs.length) {
    const { data, error } = await supabase.from('venues').select('id, name, category, address, cover_image_url').in('id', vs);
    if (error) throw error;
    (data ?? []).forEach((v) => out.set(`venue:${v.id}`, { kind: 'venue', id: v.id, title: v.name, sub: streetAddress(v.address), category: v.category ?? null, coverImageUrl: v.cover_image_url ?? null }));
  }
  if (es.length) {
    const { data, error } = await supabase.from('events').select('id, title, start_time, cover_image_url, venue:venues(name)').in('id', es);
    if (error) throw error;
    // Second line = the event's real date and venue, whichever of them exist.
    const day = (t) => { try { return new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(t)); } catch { return null; } };
    (data ?? []).forEach((e) => {
      const sub = [e.start_time ? day(e.start_time) : null, e.venue?.name ?? null].filter(Boolean).join(' · ') || null;
      out.set(`event:${e.id}`, { kind: 'event', id: e.id, title: e.title, sub, startTime: e.start_time ?? null, coverImageUrl: e.cover_image_url ?? null });
    });
  }
  return out;
}
