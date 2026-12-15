// The offline outing pack: the last copy of your outings list and each outing's
// itinerary that loaded successfully, kept on this device so the plan is still there
// when the connection drops mid-outing.
//
// Honesty: a saved copy is only shown when the live load FAILS, always with when it was
// saved (see OfflineBanner); it is never presented as current.
// Privacy: keys include the account id, so on a shared device one person's outings are
// never shown to another; everything is wiped on sign-out (SessionProvider). Losing
// access to an outing (it loads as missing) deletes its saved copy.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';

const PREFIX = 'purday.offline.v1.';
const keyFor = (userId, name) => `${PREFIX}${userId}.${name}`;

export async function readSnapshot(userId, name) {
  if (!userId) return null;
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId, name));
    const v = raw ? JSON.parse(raw) : null;
    return v && v.savedAt ? v : null;
  } catch { return null; }
}

export async function writeSnapshot(userId, name, data) {
  if (!userId) return;
  try { await AsyncStorage.setItem(keyFor(userId, name), JSON.stringify({ savedAt: new Date().toISOString(), data })); }
  catch { /* storage full or blocked: the live app still works */ }
}

export async function deleteSnapshot(userId, name) {
  if (!userId) return;
  try { await AsyncStorage.removeItem(keyFor(userId, name)); } catch { /* ignore */ }
}

// Sign-out: remove every saved outing on this device.
export async function clearAllSnapshots() {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch { /* ignore */ }
}

// Wraps a live query: saves each successful result; when the live load fails, returns
// the saved copy with offlineSavedAt set. isGone(data) = the server says it no longer
// exists for you -> the saved copy is deleted.
export function useOfflineBacked(query, userId, name, { isGone } = {}) {
  const snap = useQuery({
    queryKey: ['offlineSnapshot', userId ?? null, name],
    queryFn: () => readSnapshot(userId, name),
    enabled: !!userId && !!name,
    staleTime: Infinity,
  });
  useEffect(() => {
    if (!userId || !name || !query.isSuccess) return;
    if (isGone?.(query.data)) deleteSnapshot(userId, name);
    else writeSnapshot(userId, name, query.data);
  }, [userId, name, query.isSuccess, query.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const useSaved = query.isError && !!snap.data;
  return {
    ...query,
    data: useSaved ? snap.data.data : query.data,
    isError: query.isError && !useSaved,
    offlineSavedAt: useSaved ? snap.data.savedAt : null,
  };
}
