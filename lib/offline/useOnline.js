import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { onlineManager } from '@tanstack/react-query';

// Connectivity as the device reports it. React Query's onlineManager starts as "online"
// and only reacts to later events, so a page reloaded while offline would think it's
// online; on web we read navigator.onLine directly and seed onlineManager from it.
// Neither can detect "connected but nothing loads" — screens handle that by falling back
// to their saved copy when a load fails.
const web = Platform.OS === 'web' && typeof window !== 'undefined' && typeof navigator !== 'undefined';
if (web) onlineManager.setOnline(navigator.onLine !== false);

const subscribe = web
  ? (cb) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; }
  : (cb) => onlineManager.subscribe(cb);
const get = web ? () => navigator.onLine !== false : () => onlineManager.isOnline();

export function useOnline() {
  return useSyncExternalStore(subscribe, get, () => true);
}
