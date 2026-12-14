import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';

// Foreground location for Live Outing Mode, with an explicit battery budget.
//
// This is FOREGROUND ONLY, and that is a hard constraint rather than a simplification:
// Expo Go cannot run background location or geofencing, so a "we'll notify you when you
// arrive" feature would need a dev build. Rather than half-build it, the app is honest —
// it tracks while you have it open, and does nothing when you don't.
//
// The battery rules, in order of how much they save:
//   1. Stop entirely when the app backgrounds. No timer survives leaving the app.
//   2. Back off when stationary. Two consecutive fixes within STILL_M and the interval
//      doubles, up to MAX_MS — sitting in a café costs almost nothing.
//   3. Snap back to MIN_MS the moment real movement is detected.
//   4. Balanced accuracy, not BestForNavigation. We need "which side of 300 m", not lane
//      guidance, and the high-accuracy modes are dramatically more expensive.

const MIN_MS = 15000;    // moving
const MAX_MS = 120000;   // parked
const STILL_M = 40;      // below this between fixes counts as not having moved

function metersBetween(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371000, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// `active` gates the whole thing — pass false and no permission is requested and no
// timer runs, so a planned outing costs nothing.
export function useLiveLocation(active) {
  const [coords, setCoords] = useState(null);
  const [status, setStatus] = useState('idle');   // idle | denied | tracking
  // Mirrored in a ref because the AppState listener below is created once per `active`
  // change and would otherwise close over the status from that render — which is always
  // 'idle', since 'denied' is set later inside the same effect. Reading the state
  // variable there meant a denied permission still resumed polling on every foreground,
  // failing each fix and backing off, forever.
  const statusRef = useRef('idle');
  const timer = useRef(null);
  const interval = useRef(MIN_MS);
  const last = useRef(null);
  const stopped = useRef(false);

  useEffect(() => {
    stopped.current = false;
    if (!active) {
      setStatus('idle'); statusRef.current = 'idle';
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      return undefined;
    }

    const tick = async () => {
      if (stopped.current) return;
      try {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const moved = metersBetween(last.current, next);
        // Back off while still; snap back the instant something moves.
        interval.current = moved < STILL_M
          ? Math.min(interval.current * 2, MAX_MS)
          : MIN_MS;
        last.current = next;
        setCoords(next);
      } catch {
        interval.current = Math.min(interval.current * 2, MAX_MS);
      }
      if (!stopped.current) timer.current = setTimeout(tick, interval.current);
    };

    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setStatus('denied'); statusRef.current = 'denied'; return; }
      setStatus('tracking'); statusRef.current = 'tracking';
      tick();
    })();

    // Rule 1: nothing runs while the app is backgrounded.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        if (!timer.current && !stopped.current && statusRef.current === 'tracking') { interval.current = MIN_MS; tick(); }
      } else if (timer.current) {
        clearTimeout(timer.current); timer.current = null;
      }
    });

    return () => {
      stopped.current = true;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return { coords, status };
}
