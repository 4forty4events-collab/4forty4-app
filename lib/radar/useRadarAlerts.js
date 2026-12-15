import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useSession } from '../../providers/SessionProvider';
import { supabase } from '../supabase';
import { RADAR_RADIUS_M, RADAR_PING_INTERVAL_MS } from './radarConfig';

// Radar alerts: while the app is open, a signed-in user who switched alerts on for this
// device has their position checked every ~15 s (and only after moving 20 m) against
// the proximity engine (radar-scan edge function -> evaluate_radar_proximity). The
// engine matches standout places / events starting soon within RADAR_RADIUS_M, dedupes
// for 24 h, and queues a notification that deliver-push sends to the user's devices.
// A local notification also fires immediately so the alert is visible even where push
// isn't set up yet (Expo Go, web).
//
// Opt-in per device (AsyncStorage flag) AND the account-level notify_radar setting the
// engine checks. Foreground only: no background location is requested.

const DEVICE_FLAG = 'radar_alerts_device_v1';

export function useRadarAlertsSetting() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(DEVICE_FLAG).then((v) => setEnabled(v === '1')).catch(() => {}).finally(() => setReady(true));
  }, []);
  const set = useCallback(async (on) => {
    setEnabled(on);
    try { await AsyncStorage.setItem(DEVICE_FLAG, on ? '1' : '0'); } catch { /* keep in-memory value */ }
  }, []);
  return { enabled, ready, setEnabled: set };
}

// Mounted once (App root). Watches only when signed in + opted in on this device.
export function useRadarAlerts() {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const { enabled } = useRadarAlertsSetting();
  const [flagTick, setFlagTick] = useState(0);
  const lastPing = useRef(0);
  const busy = useRef(false);

  // Re-read the device flag when the Radar screen flips it (cheap poll, foreground only).
  useEffect(() => {
    const t = setInterval(() => setFlagTick((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);
  const [live, setLive] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(DEVICE_FLAG).then((v) => setLive(v === '1')).catch(() => {});
  }, [flagTick, enabled]);

  const active = !!userId && live;

  useEffect(() => {
    if (!active) return undefined;
    let sub = null;
    let cancelled = false;

    const evaluate = async (lat, lng) => {
      const now = Date.now();
      if (busy.current || now - lastPing.current < RADAR_PING_INTERVAL_MS) return;
      lastPing.current = now;
      busy.current = true;
      try {
        const { data, error } = await supabase.functions.invoke('radar-scan', {
          body: { mode: 'alerts', lat, lng, radius_m: RADAR_RADIUS_M },
        });
        if (error || data?.error) return;
        for (const a of data?.alerts ?? []) {
          if (Platform.OS === 'web') continue; // web has no local notifications here
          await Notifications.scheduleNotificationAsync({
            content: {
              title: a.alert_title ?? 'Purday Radar',
              body: a.alert_body ?? '',
              // Same shape routeFromPush reads for the server-sent push.
              data: { kind: a.kind, venueId: a.kind === 'venue' ? a.target_id : null, eventId: a.kind === 'event' ? a.target_id : null, source: 'radar' },
            },
            trigger: null,
          }).catch(() => {});
        }
      } finally {
        busy.current = false;
      }
    };

    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status !== 'granted' || cancelled) return;
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: RADAR_PING_INTERVAL_MS, distanceInterval: 20 },
          (pos) => { evaluate(pos.coords.latitude, pos.coords.longitude); },
        );
        if (cancelled && sub) { sub.remove(); sub = null; }
      } catch { /* location unavailable: alerts simply stay quiet */ }
    })();

    return () => { cancelled = true; if (sub) sub.remove(); };
  }, [active, userId]);
}
