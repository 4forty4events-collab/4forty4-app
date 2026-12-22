import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { haversineM } from '../geo';
import { tilesForCircle, osmCategory, OSM_TILE } from './radarModel';

// The OpenStreetMap supplement, fetched FROM THE DEVICE. overpass-api.de bans shared
// cloud IP ranges (Supabase's edge included), so a server-side fetch isn't possible.
//
// Privacy: Overpass is sent a ~1.1 km tile box, never the user's exact position.
// Load: each tile is cached on the device for 7 days; at most one network fetch per
// 30 s per device; failed tiles back off for 10 min. Data: ODbL, attributed in the UI.
// Honesty: the result says whether the items were fetched now, came from the device
// cache (and when), or OSM was unavailable. A failure is never reported as "nothing".

// Public Overpass instances, tried in order until one answers. The main instance is often
// overloaded (502/504). Two mirrors send no CORS headers, so browsers can't use them;
// the native app can.
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ...(Platform.OS === 'web' ? [] : [
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ]),
];
const NATIVE_UA = 'Purday-Radar/1.0 (travel companion app; https://github.com/4forty4events-collab/4forty4-app)';
const TTL_MS = 7 * 24 * 3600e3;
const ERROR_BACKOFF_MS = 10 * 60e3;
const MIN_FETCH_GAP_MS = 30e3;
const TILES_PER_SCAN = 4;
const KEY = (k) => `radar_osm_v1:${k}`;

let lastNetworkFetch = 0;

function query(south, west, north, east) {
  const bbox = `${south},${west},${north},${east}`;
  return `[out:json][timeout:45];(
    nw["name"]["amenity"~"^(restaurant|fast_food|food_court|cafe|ice_cream|bar|pub|nightclub|biergarten|cinema|theatre|arts_centre)$"](${bbox});
    nw["name"]["tourism"~"^(museum|gallery|attraction|viewpoint|zoo|theme_park|aquarium|hotel|guest_house|hostel|motel|apartment)$"](${bbox});
    nw["name"]["leisure"~"^(park|garden|nature_reserve|beach_resort|marina|sports_centre|water_park|fitness_centre|bowling_alley|escape_game|amusement_arcade)$"](${bbox});
    nw["name"]["historic"~"^(monument|memorial|castle|ruins|archaeological_site|fort|palace|city_gate)$"](${bbox});
  );out center tags 500;`;
}

async function readTile(key) {
  try {
    const raw = await AsyncStorage.getItem(KEY(key));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
async function writeTile(key, value) {
  try { await AsyncStorage.setItem(KEY(key), JSON.stringify(value)); } catch { /* storage full / private mode */ }
}

const REQUEST_TIMEOUT_MS = 15e3;
// The endpoint that last answered: tried first next time, so one overloaded server
// costs one timeout per session rather than one per tile.
let preferred = 0;

async function fetchFrom(endpoint, q, signal) {
  const headers = { 'content-type': 'application/x-www-form-urlencoded' };
  if (Platform.OS !== 'web') headers['user-agent'] = NATIVE_UA; // browsers send their own
  // Own time limit per request, still cancelled when the whole scan is.
  const ctrl = new AbortController();
  const onOuter = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', onOuter); }
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const resp = await fetch(endpoint, { method: 'POST', headers, body: `data=${encodeURIComponent(q)}`, signal: ctrl.signal });
    if (!resp.ok) throw new Error(`OpenStreetMap ${resp.status}`);
    const body = await resp.json();
    if (body?.error) throw new Error('OpenStreetMap refused the request');
    if (typeof body?.remark === 'string' && /error|timed out|timeout|out of memory/i.test(body.remark)) {
      throw new Error('OpenStreetMap timed out');
    }
    return body;
  } catch (e) {
    if (signal?.aborted) throw e; // the scan itself was cancelled
    if (e?.name === 'AbortError') throw new Error('OpenStreetMap timed out');
    throw e;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onOuter);
  }
}

// Any Overpass query, through the same endpoint fallback and limits as Radar (used by the
// essentials near a place). Returns the parsed body or throws.
export async function overpassQuery(q, signal, { race = false } = {}) {
  if (race) {
    // Ask every endpoint at once; the first answer wins and the others are cancelled.
    // For one small cached request, where a slow main server would otherwise cost a
    // full timeout before the mirror is tried.
    const ctrls = ENDPOINTS.map(() => new AbortController());
    const onOuter = () => ctrls.forEach((c) => c.abort());
    signal?.addEventListener?.('abort', onOuter);
    try {
      return await Promise.any(ENDPOINTS.map((u, i) => fetchFrom(u, q, ctrls[i].signal).then((body) => {
        preferred = i; ctrls.forEach((c, j) => { if (j !== i) c.abort(); }); return body;
      })));
    } catch (e) {
      if (signal?.aborted) throw signal.reason ?? e;
      throw e?.errors?.[0] ?? new Error('OpenStreetMap unavailable');
    } finally { signal?.removeEventListener?.('abort', onOuter); }
  }
  let lastErr = null;
  const order = [preferred, ...ENDPOINTS.map((_, i) => i).filter((i) => i !== preferred)];
  for (const i of order) {
    try { const body = await fetchFrom(ENDPOINTS[i], q, signal); preferred = i; return body; } catch (e) {
      if (e?.name === 'AbortError') throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('OpenStreetMap unavailable');
}

async function fetchBox(south, west, north, east, signal) {
  const q = query(south, west, north, east);
  let body = null;
  let lastErr = null;
  const order = [preferred, ...ENDPOINTS.map((_, i) => i).filter((i) => i !== preferred)];
  for (const i of order) {
    try { body = await fetchFrom(ENDPOINTS[i], q, signal); preferred = i; break; } catch (e) {
      if (e?.name === 'AbortError') throw e;
      lastErr = e;
    }
  }
  if (!body) throw lastErr ?? new Error('OpenStreetMap unavailable');
  const items = [];
  for (const el of body?.elements ?? []) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const category = osmCategory(tags);
    if (!tags.name || typeof lat !== 'number' || typeof lng !== 'number' || !category) continue;
    const keep = {};
    for (const k of ['opening_hours', 'cuisine', 'website', 'phone', 'wheelchair', 'stars', 'addr:street']) {
      if (tags[k]) keep[k] = String(tags[k]).slice(0, 200);
    }
    items.push({ osm_id: `${el.type}/${el.id}`, name: String(tags.name).slice(0, 120), category, lat, lng, tags: keep });
  }
  return items;
}

// Returns { status: 'live'|'cached'|'partial'|'unavailable'|'rate_limited', fetchedAt, cached, items, error }
export async function scanOsm({ lat, lng, radiusM, force = false, signal, onProgress } = {}) {
  const tiles = tilesForCircle(lat, lng, radiusM);
  const now = Date.now();
  const stored = await Promise.all(tiles.map((t) => readTile(t.key)));
  const byKey = new Map(tiles.map((t, i) => [t.key, stored[i]]));

  const stale = tiles.filter((t) => {
    const s = byKey.get(t.key);
    if (!s) return true;
    const age = now - s.fetchedAt;
    if (s.status === 'error') return age > ERROR_BACKOFF_MS;
    return force ? age > 3600e3 : age > TTL_MS; // "rescan" refreshes anything older than an hour
  });

  let error = null;
  let fetchedNow = false;
  let rateLimited = false;
  if (stale.length) {
    if (now - lastNetworkFetch < MIN_FETCH_GAP_MS) {
      rateLimited = true;
    } else {
      lastNetworkFetch = now;
      // One small query per ~1 km tile, nearest first, at most TILES_PER_SCAN per scan:
      // a single big box times out on dense cities. Later scans fill in the rest.
      const batch = stale.slice(0, TILES_PER_SCAN);
      let doneTiles = 0;
      onProgress?.({ done: 0, total: batch.length });
      for (const t of batch) {
        try {
          const items = await fetchBox(t.a * OSM_TILE, t.b * OSM_TILE, (t.a + 1) * OSM_TILE, (t.b + 1) * OSM_TILE, signal);
          const v = { fetchedAt: Date.now(), status: 'ok', items: items.filter((it) => `${Math.floor(it.lat / OSM_TILE)}:${Math.floor(it.lng / OSM_TILE)}` === t.key) };
          byKey.set(t.key, v);
          await writeTile(t.key, v);
          fetchedNow = true;
          doneTiles += 1;
          onProgress?.({ done: doneTiles, total: batch.length });
        } catch (e) {
          if (e?.name === 'AbortError') throw e;
          error = e?.message ?? 'OpenStreetMap unavailable';
          if (!byKey.get(t.key)) {
            const v = { fetchedAt: Date.now(), status: 'error', items: [] };
            byKey.set(t.key, v);
            await writeTile(t.key, v);
          }
          break; // the service is struggling: don't hammer it with the remaining tiles
        }
      }
    }
  }

  const ok = tiles.map((t) => byKey.get(t.key)).filter((v) => v && v.status === 'ok');
  const origin = { lat, lng };
  const items = [];
  for (const v of ok) {
    for (const it of v.items) {
      const d = haversineM(origin, it);
      if (d == null || d > radiusM) continue;
      const y = Math.sin(((it.lng - lng) * Math.PI) / 180) * Math.cos((it.lat * Math.PI) / 180);
      const x = Math.cos((lat * Math.PI) / 180) * Math.sin((it.lat * Math.PI) / 180)
        - Math.sin((lat * Math.PI) / 180) * Math.cos((it.lat * Math.PI) / 180) * Math.cos(((it.lng - lng) * Math.PI) / 180);
      const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      items.push({ ...it, distance_m: Math.round(d), bearing_deg: Math.round(bearing) });
    }
  }
  items.sort((a, b) => a.distance_m - b.distance_m);
  // OSM often maps one place twice (a point and a building outline): same name within
  // 80 m is one place.
  const kept = [];
  for (const it of items) {
    const n = it.name.trim().toLowerCase();
    if (kept.some((k) => k.name.trim().toLowerCase() === n && haversineM(k, it) < 80)) continue;
    kept.push(it);
  }
  items.length = 0; items.push(...kept);
  const oldest = ok.reduce((m, v) => (m == null || v.fetchedAt < m ? v.fetchedAt : m), null);

  let status;
  if (!ok.length) status = rateLimited ? 'rate_limited' : 'unavailable';
  else if (ok.length < tiles.length) status = 'partial';
  else status = fetchedNow && !stale.some((t) => byKey.get(t.key)?.status !== 'ok') && ok.every((v) => v.fetchedAt >= now) ? 'live' : 'cached';

  return {
    status,
    cached: status !== 'live',
    fetchedAt: oldest ? new Date(oldest).toISOString() : null,
    items: items.slice(0, 120),
    error,
  };
}
