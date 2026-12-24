// Google Places photos for venues with no photo of their own, through the place-photo edge
// function (which holds the key, the kill switch and the daily/monthly limits).
//
// Cost rules kept here:
//  - One request per venue photo per session: results (and in-flight promises) are shared, so
//    re-renders, remounts and the same venue on several surfaces never ask twice.
//  - The first refusal (switch off, a limit reached, Google denying access) stops every further
//    request for the rest of the session.
//  - The first request goes alone; only if it is answered (not refused) do others follow, at
//    most MAX_PARALLEL at once. Callers only ask when the photo is on screen.
// Nothing is persisted: Google's photo URIs are short-lived and may not be stored.
import { supabase } from '../supabase';

const MAX_PARALLEL = 4;
const results = new Map(); // key -> Promise<result|null>
let stopped = false;
let active = 0;
let probed = false; // until one answer comes back, only one request is in flight
const queue = [];

function pump() {
  while (active < (probed ? MAX_PARALLEL : 1) && queue.length) {
    const job = queue.shift();
    active += 1;
    job().finally(() => {
      active -= 1; probed = true;
      if (stopped) { while (queue.length) queue.shift()(); } // drain: each resolves null without a call
      pump();
    });
  }
}

async function call(venueId, index, kind) {
  if (stopped) return null;
  const { data, error } = await supabase.functions.invoke('place-photo', { body: { v: venueId, i: index, kind } });
  if (error || !data) { stopped = true; return null; }
  if (data.status === 'ok' && data.url) return data;
  if (['disabled', 'daily_limit', 'monthly_limit', 'error'].includes(data.status)) stopped = true;
  return data.status === 'none' ? { status: 'none', count: data.count ?? 0 } : null;
}

// Resolves to { url, attributions:[{name, uri}], mapsUrl, count } or null.
export function googlePhoto(venueId, index = 0, kind = 'card') {
  if (!venueId || stopped) return Promise.resolve(null);
  const key = `${venueId}:${index}:${kind}`;
  if (!results.has(key)) {
    results.set(key, new Promise((resolve) => {
      queue.push(() => call(venueId, index, kind).then((r) => resolve(r?.url ? r : null), () => { stopped = true; resolve(null); }));
      pump();
    }));
  }
  return results.get(key);
}

// The cached answer, if any, without asking again (for synchronous first renders).
export function googlePhotoKnown(venueId, index = 0, kind = 'card') {
  return results.get(`${venueId}:${index}:${kind}`) ?? null;
}

export function googlePhotosStopped() { return stopped; }

// "Photo: Name · Google Maps": the credit Google requires wherever its photo is shown.
export function googleCreditText(r) {
  const names = (r?.attributions ?? []).map((a) => a.name).filter(Boolean);
  return names.length ? `Photo: ${names.join(', ')} · Google Maps` : 'Photo: Google Maps';
}
