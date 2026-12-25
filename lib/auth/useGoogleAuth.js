import { useState, useCallback } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../supabase';
import { rememberReturnPath, takeWebAuthError, WEB_CALLBACK_PATH } from './webOAuthReturn';

WebBrowser.maybeCompleteAuthSession();

// Reusable Google OAuth (PKCE) sign-in. Extracted so the auth gateway and any
// other entry point share one implementation. On success, onAuthStateChange (in
// SessionProvider) picks up the session — callers just re-render. Returns true on
// success, false on cancel; surfaces `error` for display.
export function useGoogleAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(() => takeWebAuthError());

  const signIn = useCallback(async () => {
    setError(null);
    setLoading(true);
    let leaving = false;
    try {
      if (Platform.OS === 'web') {
        // Same-tab redirect; webOAuthReturn finishes the sign-in when the tab comes back.
        rememberReturnPath();
        const { error: oauthErr } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          // prompt=select_account: always show Google's account chooser, so someone with
          // several Google accounts can pick one instead of being signed in as the last used.
          options: { redirectTo: window.location.origin + WEB_CALLBACK_PATH, queryParams: { prompt: 'select_account' } },
        });
        if (oauthErr) throw oauthErr;
        leaving = true; // the tab is navigating to Google; keep the spinner up
        return false;
      }
      const redirectTo = Linking.createURL('auth-callback');
      const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      });
      if (oauthErr) throw oauthErr;
      if (!data?.url) throw new Error('Could not start Google sign-in.');

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success' || !result.url) return false; // cancelled

      const { queryParams } = Linking.parse(result.url);
      const code = queryParams?.code;
      if (!code) throw new Error('No auth code returned — check the redirect URL is registered in Supabase.');

      const { error: exErr } = await supabase.auth.exchangeCodeForSession(String(code));
      if (exErr) throw exErr;
      return true;
    } catch (e) {
      setError(e?.message ?? 'Sign-in failed');
      return false;
    } finally {
      if (!leaving) setLoading(false);
    }
  }, []);

  return { signIn, loading, error };
}
