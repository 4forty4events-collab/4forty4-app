import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '../supabase';

// Photos in conversations: private, like voice notes (supabase/functions/chat-photo).
const EDGE = 1600;
const err = (key) => Object.assign(new Error(key), { i18nKey: `chat.${key}` });
const CODES = { too_big: 'photoBig', too_many: 'photoMany', not_allowed: 'photoNo', bad_photo: 'photoBad' };
async function call(body, ms = 20_000) {
  let timer; const guard = new Promise((_, rej) => { timer = setTimeout(() => rej(err('photoFail')), ms); });
  const { data, error } = await Promise.race([supabase.functions.invoke('chat-photo', { body }), guard]).finally(() => clearTimeout(timer));
  if (!error) return data;
  throw err(CODES[await error.context?.json?.().then((j) => j?.error, () => null)] ?? 'photoFail');
}
export async function photosAvailable() { try { return (await call({ action: 'status' }, 8000))?.available === true; } catch { return false; } }

// Always redrawn as a new JPEG, which leaves out what the camera wrote (place, time, phone). If that
// can't be done the photo is not sent: unlike the public upload, there is no "send the original".
export async function preparePhoto({ uri, width, height }) {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    if (!width || !height || Math.max(width, height) > EDGE) ctx.resize(height > width ? { height: EDGE } : { width: Math.min(EDGE, width || EDGE) });
    const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.72, format: SaveFormat.JPEG });
    const blob = await (await fetch(out.uri)).blob();
    return { id: crypto.randomUUID(), uri: out.uri, blob, width: Math.round(out.width), height: Math.round(out.height) };
  } catch { throw err('photoBad'); }
}
// Safe to repeat with the same photo: the id makes every step idempotent.
export async function uploadPhoto(p, { peerId, groupId, tripId }) {
  const made = await call({ action: 'create', id: p.id, bytes: p.blob.size, width: p.width, height: p.height, ...(tripId ? { tripId } : groupId ? { groupId } : { peerId }) });
  if (made.ready) return;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 60_000); let put;
  try { put = await fetch(made.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: p.blob, signal: ctrl.signal }); } catch { throw err('photoFail'); } finally { clearTimeout(timer); }
  if (!put.ok) throw err('photoFail');
  await call({ action: 'finish', id: p.id });
}
export const viewUrl = async (id) => (await call({ action: 'view', id })).url;
export const purgePhotos = () => { call({ action: 'purge' }).catch(() => {}); };
