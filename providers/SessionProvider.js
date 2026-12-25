import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearAllSnapshots } from '../lib/offline/offlinePack';
import { mergeGuestSaves } from '../lib/guestSaves';

const SessionContext = createContext(undefined);

export function SessionProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  // How many device (guest) saves were just copied into the account; the Saved tab
  // says so once, then clears it.
  const [mergedSaves, setMergedSaves] = useState(0);
  const mergeDeviceSaves = (userId) => {
    mergeGuestSaves(userId).then((n) => { if (n) setMergedSaves(n); }).catch(() => {});
  };

  // The profile is loaded once per signed-in user. getSession() and the INITIAL_SESSION
  // event both report the same user at start-up, and TOKEN_REFRESHED repeats it hourly;
  // each used to fetch the profile again.
  const loadedFor = useRef(null);
  const loadProfile = async (userId, force = false) => {
    if (!force && loadedFor.current === userId) return;
    loadedFor.current = userId;
    const { data, error } = await supabase
      .from('profiles')
      .select('id, market, is_admin')
      .eq('id', userId)
      .single();
    if (!error) setProfile(data);
    else loadedFor.current = null; // let the next auth event retry
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      setSession(initialSession);
      if (initialSession) await loadProfile(initialSession.user.id);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession) { loadProfile(newSession.user.id); mergeDeviceSaves(newSession.user.id); }
      else { loadedFor.current = null; setProfile(null); clearAllSnapshots(); } // signed out: no saved outings stay behind
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // MarketProvider calls this to persist a market choice without owning the
  // profiles table itself — keeps "who the user is" and "what they're viewing"
  // as separate concerns that happen to share one fact.
  const setProfileMarket = async (market) => {
    if (!session) return;
    setProfile((prev) => (prev ? { ...prev, market } : prev));
    await supabase.from('profiles').update({ market }).eq('id', session.user.id);
  };

  return (
    <SessionContext.Provider value={{ session, profile, loading, setProfileMarket, mergedSaves, clearMergedSaves: () => setMergedSaves(0) }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used within SessionProvider');
  return ctx;
}
