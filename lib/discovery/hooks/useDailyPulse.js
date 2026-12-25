import { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutAnimation, Platform, UIManager } from 'react-native';
import { supabase } from '../../supabase';
import { uniqueTopic } from '../../realtime/topic';
import { fetchProgramme } from '../../events/eventsRepository';

// Android needs this opt-in for LayoutAnimation to run.
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// The Daily Pulse feed: every dated event that isn't over (lib/events),
// chronological, with a live Supabase realtime binding. Any promoter INSERT / UPDATE /
// DELETE on an event in this market re-pulls and gently LayoutAnimates the change in —
// so a newly boosted event floats up seamlessly with no manual refresh. The boosted
// (is_featured) event is surfaced as the Spotlight; the rest form the stream.
//
// Realtime requires `events` in the supabase_realtime publication — see the migration
// 20260710150000_events_realtime.sql. Without it the fetch still works; only the live
// push is silent.
export function useDailyPulse(market) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const mounted = useRef(true);

  const load = useCallback(
    async (animate) => {
      if (!market) return;
      let data; let e;
      try { data = await fetchProgramme(market); } catch (err) { e = err; }
      if (!mounted.current) return;
      if (e) {
        setError(e.message);
        setLoading(false);
        return;
      }
      // Animate realtime-driven changes (reorders / boosts) so they glide in.
      if (animate) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setEvents(data);
      setError(null);
      setLoading(false);
    },
    [market],
  );

  useEffect(() => {
    mounted.current = true;
    setLoading(true);
    load(false);
    return () => {
      mounted.current = false;
    };
  }, [load]);

  // One realtime channel per market; mirrors the trip-workspace subscription pattern.
  useEffect(() => {
    if (!market) return undefined;
    const channel = supabase
      .channel(uniqueTopic(`daily-pulse:${market}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events', filter: `market=eq.${market}` },
        () => load(true),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [market, load]);

  return { events, loading, error, reload: () => load(false) };
}
