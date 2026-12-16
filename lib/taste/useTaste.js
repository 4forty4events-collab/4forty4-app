import { useEffect, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { useSession } from '../../providers/SessionProvider';
import { useMarket } from '../../providers/MarketProvider';
import { getGuestSaves } from '../guestSaves';
import { buildTaste } from './taste';
import { getDeviceViews, loadTasteOff, getTasteOff, setTasteOff, subscribeTasteOff } from './deviceSignals';
import { useSettings, useUpdateSettings } from '../profile/hooks';

// Signals come from the account when signed in (saves, outing stops, place pages opened)
// and from this device for guests (saves + pages opened). Categories are read from the
// venue rows themselves, in the current market only.
async function loadSignals(userId, market) {
  let raw = [];
  if (userId) {
    const [saves, views, stops] = await Promise.all([
      supabase.from('saved_items').select('venue_id, list_type, saved_at').eq('user_id', userId).not('venue_id', 'is', null).order('saved_at', { ascending: false }).limit(150),
      supabase.from('interactions').select('venue_id, created_at').eq('user_id', userId).eq('type', 'view').not('venue_id', 'is', null).order('created_at', { ascending: false }).limit(150),
      supabase.from('trip_items').select('venue_id, created_at').eq('added_by', userId).not('venue_id', 'is', null).order('created_at', { ascending: false }).limit(100),
    ]);
    for (const r of saves.data ?? []) raw.push({ id: r.venue_id, type: r.list_type === 'wishlist' ? 'wishlist' : 'favorite', at: r.saved_at });
    for (const r of views.data ?? []) raw.push({ id: r.venue_id, type: 'view', at: r.created_at });
    for (const r of stops.data ?? []) raw.push({ id: r.venue_id, type: 'stop', at: r.created_at });
  } else {
    const [saves, views] = await Promise.all([getGuestSaves(), getDeviceViews()]);
    for (const s of saves) if (s.kind === 'venue') raw.push({ id: s.id, type: s.list === 'wishlist' ? 'wishlist' : 'favorite', at: s.savedAt });
    for (const v of views) raw.push({ id: v.id, type: 'view', at: v.at });
  }
  const ids = [...new Set(raw.map((r) => r.id))].slice(0, 250);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('venues').select('id, category').in('id', ids).eq('market', market);
  if (error) throw error;
  const cat = new Map((data ?? []).map((v) => [v.id, v.category]));
  return raw.filter((r) => cat.get(r.id)).map((r) => ({ ...r, category: cat.get(r.id) }));
}

// On/off: signed-in people use their account's "Personalized recommendations" setting
// (Settings → Privacy), so it follows them across devices; guests get a device switch.
export function useTasteSwitch() {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const settings = useSettings(userId);
  const update = useUpdateSettings(userId);
  useEffect(() => { loadTasteOff(); }, []);
  const deviceOff = useSyncExternalStore(subscribeTasteOff, getTasteOff, getTasteOff);
  if (userId) {
    const on = settings.data ? settings.data.personalizedRecs !== false : true;
    return { enabled: on, setEnabled: (v) => update.mutate({ personalizedRecs: !!v }) };
  }
  return { enabled: !deviceOff, setEnabled: (v) => setTasteOff(!v) };
}

// { taste: the profile to apply (null when off or not enough history),
//   profile: the profile even when switched off (so the UI can offer to turn it back on),
//   enabled, setEnabled }
export function useTaste() {
  const { session } = useSession();
  const { market } = useMarket();
  const userId = session?.user?.id ?? null;
  const { enabled, setEnabled } = useTasteSwitch();
  const q = useQuery({
    queryKey: ['taste', userId ?? 'guest', market],
    queryFn: async () => buildTaste(await loadSignals(userId, market)),
    enabled: !!market,
    staleTime: 3 * 60_000,
  });
  const profile = q.data ?? null;
  return { taste: enabled ? profile : null, profile, enabled, setEnabled, isLoading: q.isLoading };
}
