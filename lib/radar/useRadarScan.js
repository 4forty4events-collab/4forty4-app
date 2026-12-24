import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import { supabase } from '../supabase';
import { scanOsm } from './osm';
import { buildResults, dedupeOsm, followShouldRescan } from './radarModel';
export { FOLLOW_MIN_MOVE_M, FOLLOW_MAX_AGE_MS } from './radarModel';
import { haversineM } from '../geo';

// One Radar scan = where am I + what's around. Two sources, shown as they land:
//   1. our catalog via the radar_scan RPC (fast; runs under the caller's RLS)
//   2. the OpenStreetMap supplement fetched by the device (slower; cached 7 days)
// The catalog never waits for OSM. Every phase is surfaced so the screen can say
// exactly what is happening and how current it is.

// City centres for scanning without location access. Stated as such in the UI.
export const MARKET_CENTRES = {
  DZ: { lat: 36.7538, lng: 3.0588, label: 'Algiers centre' },
  ZW: { lat: -17.8292, lng: 31.0522, label: 'Harare centre' },
};

const MIN_RESCAN_GAP_MS = 8000;
export function useRadarScan() {
  const [origin, setOrigin] = useState(null);          // { lat, lng, accuracy, label, isDevice }
  const [locationState, setLocationState] = useState('idle'); // idle|asking|denied|unavailable|ok
  const [catalog, setCatalog] = useState({ status: 'idle', rows: [], error: null, at: null });
  const [osm, setOsm] = useState({ status: 'idle', items: [], fetchedAt: null, cached: false, error: null });
  const lastScan = useRef(0);
  const run = useRef(0);
  const abort = useRef(null);

  useEffect(() => () => abort.current?.abort?.(), []);

  const locate = useCallback(async () => {
    setLocationState('asking');
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setLocationState('denied'); return null; }
      // A recent fix first (instant), then a fresh one if that is missing or old.
      let pos = await Location.getLastKnownPositionAsync({ maxAge: 120000, requiredAccuracy: 200 }).catch(() => null);
      if (!pos) pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const o = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? null, label: 'Your location', isDevice: true };
      setLocationState('ok');
      return o;
    } catch {
      setLocationState('unavailable');
      return null;
    }
  }, []);

  const scan = useCallback(async ({ radiusM, from = null, forceOsm = false } = {}) => {
    const now = Date.now();
    if (now - lastScan.current < MIN_RESCAN_GAP_MS && !from) return; // debounce rapid taps
    lastScan.current = now;
    const id = ++run.current;
    abort.current?.abort?.();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abort.current = ctrl;

    const o = from ?? (await locate());
    if (!o || id !== run.current) return;
    setOrigin(o);

    setCatalog((c) => ({ ...c, status: 'loading', error: null }));
    setOsm((s) => ({ ...s, status: 'loading', error: null, progress: null }));

    const catalogP = supabase.rpc('radar_scan', { p_lat: o.lat, p_lng: o.lng, p_radius_m: Math.round(radiusM), p_limit: 100 })
      .then(({ data, error }) => {
        if (id !== run.current) return null;
        if (error) { setCatalog({ status: 'error', rows: [], error: error.message, at: new Date().toISOString() }); return null; }
        setCatalog({ status: 'ok', rows: data ?? [], error: null, at: new Date().toISOString() });
        return data ?? [];
      })
      .catch((e) => {
        if (id === run.current) setCatalog({ status: 'error', rows: [], error: e?.message ?? 'Network error', at: new Date().toISOString() });
        return null;
      });

    scanOsm({
      lat: o.lat, lng: o.lng, radiusM, force: forceOsm, signal: ctrl?.signal,
      onProgress: (progress) => { if (id === run.current) setOsm((s) => (s.status === 'loading' ? { ...s, progress } : s)); },
    })
      .then(async (res) => {
        const rows = await catalogP;
        if (id !== run.current) return;
        const items = dedupeOsm(res.items, rows ?? [], haversineM);
        setOsm({ ...res, items });
      })
      .catch((e) => {
        if (e?.name === 'AbortError' || id !== run.current) return;
        setOsm({ status: 'unavailable', items: [], fetchedAt: null, cached: false, error: e?.message ?? 'OpenStreetMap unavailable' });
      });
  }, [locate]);

  // ---- follow mode -------------------------------------------------------------------
  const [follow, setFollowState] = useState(false);
  const [followMoves, setFollowMoves] = useState(0);
  const sub = useRef(null);
  const lastFix = useRef({ at: 0, pos: null });
  const stopWatch = useCallback(() => { sub.current?.remove?.(); sub.current = null; }, []);
  const startWatch = useCallback(async (radiusRef) => {
    stopWatch();
    const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (!perm || perm.status !== 'granted') { setLocationState('denied'); setFollowState(false); return; }
    try {
      sub.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 30000 },
        (p) => {
          const pos = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null, label: 'Your location', isDevice: true };
          if (pos.accuracy != null && pos.accuracy > 500) return; // too vague to act on
          const now = Date.now();
          if (!followShouldRescan({ last: lastFix.current.pos, pos, radiusM: radiusRef.current, lastAt: lastFix.current.at, now })) return;
          lastFix.current = { at: now, pos };
          setLocationState('ok');
          setFollowMoves((n) => n + 1);
          scan({ radiusM: radiusRef.current, from: pos });
        },
      );
    } catch { setLocationState('unavailable'); setFollowState(false); }
  }, [scan, stopWatch]);
  useEffect(() => stopWatch, [stopWatch]);

  const results = buildResults({
    catalog: catalog.rows,
    osm: osm.items.length ? { items: osm.items, cached: osm.cached, fetchedAt: osm.fetchedAt } : null,
  });

  return { origin, locationState, catalog, osm, results, scan, locate, follow, setFollowState, followMoves, startWatch, stopWatch, lastFix };
}

// Runs follow mode for a screen: watching only while `active` (screen focused) and the app
// is in the foreground. Pauses on blur/background, resumes on return; never runs hidden.
export function useRadarFollow({ follow, active, radiusM, startWatch, stopWatch, lastFix }) {
  const radiusRef = useRef(radiusM);
  radiusRef.current = radiusM;
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const s = AppState.addEventListener('change', (st) => setAppActive(st === 'active'));
    return () => s.remove();
  }, []);
  const running = follow && active && appActive;
  useEffect(() => {
    if (!running) { stopWatch(); return undefined; }
    lastFix.current = { at: 0, pos: null };
    startWatch(radiusRef);
    return () => stopWatch();
  }, [running, startWatch, stopWatch, lastFix]);
  return running;
}
