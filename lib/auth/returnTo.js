// Where to go back to after signing in, and what the person was in the middle of doing.
//
// Signing in with Google leaves the page on the web. The Sign in screen has its own address,
// so "the address we left from" was the sign-in page itself and everyone landed on Discover.
// The app reports each page it shows; the last one that isn't about signing in is the one
// to return to.
const JOIN_KEY = 'purday.auth.join';
const JOIN_FOR_MS = 20 * 60_000;
const isAuthPath = (p) => /^\/?(sign-?in|auth-callback)\b/i.test(p ?? '');

let last = null;
export function notePath(path) { if (path && !isAuthPath(path)) last = path.startsWith('/') ? path : `/${path}`; }
export function returnPath(current) { return isAuthPath(current) ? last ?? '/' : current; }

// "Join" pressed while signed out: finish it once they are back, on that outing only.
let memory = null;
export function rememberJoin(key) {
  memory = { key, at: Date.now() };
  try { sessionStorage.setItem(JOIN_KEY, JSON.stringify(memory)); } catch { /* native, or storage blocked */ }
}
export function wantsJoin(key) {
  let m = memory;
  try { m = m ?? JSON.parse(sessionStorage.getItem(JOIN_KEY) ?? 'null'); } catch { /* ignore */ }
  return !!m && m.key === key && Date.now() - m.at < JOIN_FOR_MS;
}
export function forgetJoin() { memory = null; try { sessionStorage.removeItem(JOIN_KEY); } catch { /* ignore */ } }

// Google refuses to sign people in inside the browsers built into these apps.
export function inAppBrowser(ua = typeof navigator !== 'undefined' ? navigator.userAgent ?? '' : '') {
  return /\b(FBAN|FBAV|FB_IAB|Instagram|Messenger|musical_ly|BytedanceWebview|TikTok|Snapchat|Line)\b/i.test(ua);
}
