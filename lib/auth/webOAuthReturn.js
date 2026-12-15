// Web only: completes a Google sign-in that came back to the app by full-page redirect.
//
// On the web, sign-in navigates the tab to Google (popups are blocked in installed PWAs
// and often on mobile Safari) and Google/Supabase send the tab back to
// <origin>/auth-callback?code=... . This module runs once, before navigation mounts:
// it takes the code out of the address bar, puts the user back on the page they started
// from, and exchanges the code for a session (PKCE; the verifier is in localStorage).
// SessionProvider's onAuthStateChange then sees the new session.
import { Platform } from 'react-native';
import { supabase } from '../supabase';

const RETURN_KEY = 'purday.auth.return';
export const WEB_CALLBACK_PATH = '/auth-callback';

let pendingError = null;

// Library errors are written for developers; the person signing in gets plain words.
function friendly(raw) {
  const m = String(raw || '').toLowerCase();
  if (m.includes('access_denied') || m.includes('cancel')) return 'Sign-in was cancelled.';
  if (m.includes('code verifier') || m.includes('expired') || m.includes('invalid')) {
    return "Sign-in didn't finish in this browser tab. Please try again.";
  }
  return 'Sign-in failed. Please try again.';
}

// Called just before leaving for Google: remember where to come back to.
export function rememberReturnPath() {
  try {
    const { pathname, search, hash } = window.location;
    // Coming back to a sign-in page after signing in makes no sense: go home instead.
    const back = pathname === WEB_CALLBACK_PATH || /sign-?in/i.test(pathname) ? '/' : pathname + search + hash;
    sessionStorage.setItem(RETURN_KEY, back);
  } catch { /* storage blocked: we return to the home page */ }
}

// One-shot: the error from a failed redirect sign-in, for the sign-in UI to show.
export function takeWebAuthError() {
  const e = pendingError;
  pendingError = null;
  return e;
}

function completeFromUrl() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.pathname !== WEB_CALLBACK_PATH) return;
  const code = url.searchParams.get('code');
  const err = url.searchParams.get('error_description') || url.searchParams.get('error');
  let back = '/';
  try { back = sessionStorage.getItem(RETURN_KEY) || '/'; sessionStorage.removeItem(RETURN_KEY); } catch { /* ignore */ }
  // Never leave the one-time code in the address bar or history.
  window.history.replaceState(null, '', back);
  if (err) { pendingError = friendly(err); return; }
  if (!code) return;
  supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
    if (error) pendingError = friendly(error.message);
  }, (e) => { pendingError = friendly(e?.message); });
}

completeFromUrl();
