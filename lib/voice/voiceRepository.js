import { supabase } from '../supabase';

const err = (key, extra) => Object.assign(new Error(key), { i18nKey: `voice.${key}` }, extra);
const CODES = { too_long: 'tooLong', too_many: 'tooMany', not_allowed: 'notAllowed', not_configured: 'off', bad_audio: 'failed' };

async function call(body, ms = 20_000) {
  const work = supabase.functions.invoke('voice-note', { body });
  let timer; const guard = new Promise((_, rej) => { timer = setTimeout(() => rej(err('sendFailed')), ms); });
  const { data, error } = await Promise.race([work, guard]).finally(() => clearTimeout(timer));
  if (!error) return data;
  const code = await error.context?.json?.().then((j) => j?.error, () => null);
  throw err(CODES[code] ?? 'sendFailed', { code, gone: code === 'not_found' });
}

// Off until the private bucket and the migration exist: then nothing about voice is shown.
export async function voiceAvailable() {
  try { return (await call({ action: 'status' }, 8000))?.available === true; } catch { return false; }
}

// Safe to repeat with the same note: the id makes every step idempotent.
export async function uploadVoice(note, { peerId, groupId, tripId }) {
  const made = await call({ action: 'create', id: note.id, mime: note.mime, bytes: note.blob.size, durationMs: note.durationMs, waveform: note.waveform, ...(tripId ? { tripId } : groupId ? { groupId } : { peerId }) });
  if (!made.ready) {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 60_000);
    let put;
    try { put = await fetch(made.uploadUrl, { method: 'PUT', headers: { 'Content-Type': note.mime }, body: note.blob, signal: ctrl.signal }); } catch { throw err('sendFailed'); } finally { clearTimeout(timer); }
    if (!put.ok) throw err('sendFailed');
    await call({ action: 'finish', id: note.id });
  }
}

export async function sendVoice(note, { senderId, peerId, groupId, tripId }) {
  await uploadVoice(note, { peerId, groupId, tripId });
  const row = { sender_id: senderId, body: 'voice', voice_note_id: note.id };
  const { error } = tripId ? await supabase.from('trip_messages').insert({ trip_id: tripId, user_id: senderId, body: 'voice', voice_note_id: note.id }) : groupId
    ? await supabase.from('group_messages').insert({ ...row, group_id: groupId })
    : await supabase.from('direct_messages').insert({ ...row, recipient_id: peerId });
  if (!error) return;
  // The first attempt landed and only its answer was lost: already sent, not an error.
  const { data } = await supabase.from(tripId ? 'trip_messages' : groupId ? 'group_messages' : 'direct_messages').select('id').eq('voice_note_id', note.id).maybeSingle();
  if (!data) throw error;
}

export async function playUrl(id) { return (await call({ action: 'play', id })).url; }

// The row is already gone when the message is; this only makes storage follow at once.
export function purgeVoice() { call({ action: 'purge' }).catch(() => {}); }

// Length and waveform for the notes in view. Never the audio: that loads when you press play.
export async function fetchVoiceMeta(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('voice_notes').select('id, duration_ms, waveform').in('id', ids.slice(i, i + 100));
    if (error) throw error;
    data.forEach((v) => out.set(v.id, { id: v.id, durationMs: v.duration_ms, waveform: v.waveform ?? [] }));
  }
  return out;
}
