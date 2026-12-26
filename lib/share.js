// Sharing that works on every platform Purday runs on.
//
// Shared links always use Purday's public domain (https://purday.app), whatever host
// the app is running on (preview deploys, localhost, native). EXPO_PUBLIC_SHARE_URL
// overrides it, e.g. for a staging domain.
import { Platform, Share } from 'react-native';

const SHARE_BASE = (process.env.EXPO_PUBLIC_SHARE_URL || 'https://purday.app').replace(/\/+$/, '');

export function webBase() {
  return SHARE_BASE;
}

export function placeLink(kind, id) {
  const b = webBase();
  return b && id ? `${b}/p/${kind === 'event' ? 'event' : 'venue'}/${id}` : null;
}

export function profileLink(id) {
  return id ? `${webBase()}/u/${id}` : null;
}

// Web only: true once the text is on the clipboard.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function collectionLink(slug) {
  const b = webBase();
  return b && slug ? `${b}/c/${slug}` : null;
}

// Returns 'shared' | 'copied' | 'cancelled' | 'failed'. 'copied' means there was no
// share sheet (e.g. desktop Firefox) and the link/text went to the clipboard instead,
// so the caller should say "Link copied".
export async function shareContent({ title, text, url }) {
  const message = url ? `${text}\n${url}` : text;
  if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
    if (navigator.share) {
      try { await navigator.share({ title, text, url: url || undefined }); return 'shared'; }
      catch (e) { if (e?.name === 'AbortError') return 'cancelled'; /* fall through to copy */ }
    }
    try { await navigator.clipboard.writeText(url || message); return 'copied'; }
    catch { return 'failed'; }
  }
  try {
    const r = await Share.share({ title, message, url: url || undefined });
    return r?.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch { return 'failed'; }
}
