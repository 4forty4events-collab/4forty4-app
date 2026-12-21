// "Available offline": an explicit, user-started download of what someone needs without
// a connection — their saved places and their upcoming outings, the screens that show
// them, the fonts, and photos where practical. Nothing else is cached.
//
// Photos (web only): catalogue photos are full-size originals served without CORS, so a
// browser can only keep them as opaque responses that count heavily against storage.
// We keep the cover of at most PHOTO_CAP places — upcoming stops first, then favourites —
// using the smaller derivative when one exists, and say how many were kept.
//
// Every number shown to the person comes from this run's results (the pack record).
import { Platform } from 'react-native';
import { writeSnapshot, readSnapshot, deleteSnapshot, listSnapshotKeys, OFFLINE_IMG_CACHE } from './offlinePack';
import { fetchSavedItems } from '../saves';
import { fetchGuestSavedItems } from '../guestSaves';
import { normalizeVenue, normalizeEvent } from '../feed';
import { getMyTrips, fetchTripItinerary } from '../coordination/coordinationRepository';
import { imageSources } from '../images/variants';

export const PHOTO_CAP = 20;

function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

// Upcoming = not finished: undated, or ending today or later (yesterday kept for late nights).
export function isUpcomingTrip(trip, now = new Date()) {
  if (!trip || trip.status === 'cancelled' || trip.status === 'completed') return false;
  const end = trip.endDate ?? trip.startDate;
  if (!end) return true;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return end >= ymd(y);
}

export const readPack = (uid) => readSnapshot(uid, 'pack').then((s) => (s ? { ...s.data, savedAt: s.savedAt } : null));

// A photo that takes longer than this is skipped (and counted as not kept): on a weak
// connection one heavy original must not hold up everything else.
const PHOTO_TIMEOUT_MS = 20000;

async function cachePhotos(urls, onDone = () => {}) {
  if (Platform.OS !== 'web' || typeof caches === 'undefined' || !urls.length) return { kept: 0, failed: 0 };
  const cache = await caches.open(OFFLINE_IMG_CACHE);
  let kept = 0, failed = 0;
  const one = async (url) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), PHOTO_TIMEOUT_MS);
    try {
      if (!(await cache.match(url))) {
        const res = await fetch(url, { mode: 'no-cors', credentials: 'omit', signal: ctl.signal });
        if (res.type !== 'opaque' && !res.ok) throw new Error('photo');
        await cache.put(url, res);
      }
      kept += 1;
    } catch { failed += 1; } finally { clearTimeout(timer); }
    onDone(kept + failed);
  };
  const queue = [...urls];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  return { kept, failed };
}

// The screens and fonts an offline visit needs. Fetching them goes through the service
// worker, which keeps them (sw.js: cache-first for /_expo/static and /fonts).
async function warmShell() {
  if (Platform.OS !== 'web') return;
  await Promise.allSettled([
    import('../../screens/SavedScreen'), import('../../screens/TripsScreen'),
    import('../../screens/TripWorkspaceScreen'), import('../../screens/OfflineScreen'),
  ]);
  try {
    const urls = new Set();
    for (const sheet of Array.from(document.styleSheets)) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of Array.from(rules ?? [])) {
        if (r.type === 5) for (const m of (r.style?.getPropertyValue('src') ?? '').matchAll(/url\(["']?([^"')]+)/g)) if (m[1].startsWith('/fonts/')) urls.add(m[1]);
      }
    }
    await Promise.allSettled([...urls].map((u) => fetch(u)));
    try { await fetch('/', { cache: 'reload' }); } catch { /* the worker already holds the shell */ }
  } catch { /* fonts fall back to system faces offline */ }
}

// onStep({ step: 'places'|'outings'|'photos'|'app', done, total }) — real counts only.
export async function downloadPack({ userId, onStep = () => {} }) {
  const uid = userId ?? 'guest';
  const result = { places: 0, outings: 0, outingTitles: [], photos: 0, photosWanted: 0, photosFailed: 0, signedIn: !!userId };

  onStep({ step: 'places', done: 0, total: 2 });
  const lists = {};
  for (const [i, list] of ['favorite', 'wishlist'].entries()) {
    lists[list] = userId
      ? await fetchSavedItems(userId, normalizeVenue, normalizeEvent, { list })
      : await fetchGuestSavedItems(normalizeVenue, normalizeEvent, { list });
    await writeSnapshot(uid, `saved.${list}`, lists[list]);
    onStep({ step: 'places', done: i + 1, total: 2 });
  }
  result.places = lists.favorite.length + lists.wishlist.length;

  const stopImages = [];
  if (userId) {
    const trips = await getMyTrips(userId);
    await writeSnapshot(uid, 'trips', trips);
    const upcoming = trips.filter((tr) => isUpcomingTrip(tr));
    // Outings no longer upcoming lose their saved copy (they were kept for an outing that's over).
    const keep = new Set(upcoming.map((tr) => `trip.${tr.id}`));
    for (const k of await listSnapshotKeys(uid)) if (k.startsWith('trip.') && !keep.has(k)) await deleteSnapshot(uid, k);
    for (const [i, tr] of upcoming.entries()) {
      onStep({ step: 'outings', done: i, total: upcoming.length });
      const it = await fetchTripItinerary(tr.id);
      if (!it?.trip) continue;
      await writeSnapshot(uid, `trip.${tr.id}`, it);
      result.outings += 1;
      result.outingTitles.push(it.trip.title);
      for (const s of it.items ?? []) if (s.coverImageUrl) stopImages.push(s.coverImageUrl);
    }
    onStep({ step: 'outings', done: upcoming.length, total: upcoming.length });
  }

  const wanted = [...new Set([...stopImages, ...lists.favorite.map((p) => p.imageUrl), ...lists.wishlist.map((p) => p.imageUrl)].filter(Boolean))]
    .slice(0, PHOTO_CAP).map((u) => imageSources(u, 'w800')[0] ?? u);
  result.photosWanted = wanted.length;
  onStep({ step: 'photos', done: 0, total: wanted.length });
  // Places and outings are already on the device: record that now, so leaving the page
  // during the photos doesn't lose it.
  await writeSnapshot(uid, 'pack', result);
  const ph = await cachePhotos(wanted, (n) => onStep({ step: 'photos', done: n, total: wanted.length }));
  result.photos = ph.kept; result.photosFailed = ph.failed;

  onStep({ step: 'app', done: 0, total: 1 });
  await warmShell();
  await writeSnapshot(uid, 'pack', result);
  return result;
}

export async function removePack(userId) {
  const uid = userId ?? 'guest';
  for (const k of await listSnapshotKeys(uid)) await deleteSnapshot(uid, k);
  if (Platform.OS === 'web' && typeof caches !== 'undefined') { try { await caches.delete(OFFLINE_IMG_CACHE); } catch { /* none */ } }
}

// The browser's own estimate of what Purday stores (padded for opaque photos), or null.
export async function storageEstimate() {
  try { return typeof navigator !== 'undefined' && navigator.storage?.estimate ? await navigator.storage.estimate() : null; } catch { return null; }
}
