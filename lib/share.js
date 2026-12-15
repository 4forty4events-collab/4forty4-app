// Sharing that works on every platform Purday runs on.
//
// Links point at the address the web app is actually served from: on the web that is
// the current origin; on native it is EXPO_PUBLIC_WEB_URL when configured, and no link
// otherwise (a text-only share beats a link to a host that serves nothing).
import { Platform, Share } from 'react-native';

export function webBase() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  const env = process.env.EXPO_PUBLIC_WEB_URL;
  return env ? env.replace(/\/+$/, '') : null;
}

export function placeLink(kind, id) {
  const b = webBase();
  return b && id ? `${b}/p/${kind === 'event' ? 'event' : 'venue'}/${id}` : null;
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
