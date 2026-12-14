// Live outing progress — everything the live hero shows, computed from real rows.
//
// Pure and synchronous: the itinerary and the trip are the only inputs, so the dashboard
// can never display a number the database does not support. Anything unknowable returns
// null and the UI omits that tile rather than showing a zero (Design Bible §3.5).
//
// Distance travelled is deliberately NOT included. We do not track a path — location is
// sampled in the foreground only, so any "distance travelled" figure would be an artefact
// of how often the app happened to be open. What we can honestly report is the distance
// *between stops*, which is a property of the plan, not of the phone.

import { haversineM } from '../geo';

export const STOP_STATES = ['upcoming', 'current', 'completed', 'skipped'];

// Itinerary order: day, then explicit sort, then insertion. Matches the RPCs' ORDER BY
// so client and server always agree on "the next stop".
export function orderStops(items) {
  return [...(items ?? [])].sort((a, b) => (
    String(a.dayDate ?? '').localeCompare(String(b.dayDate ?? ''))
    || (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
    || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
  ));
}

export function currentStop(items) {
  return orderStops(items).find((it) => it.state === 'current') ?? null;
}

export function nextStop(items) {
  return orderStops(items).find((it) => it.state === 'upcoming') ?? null;
}

// Average minutes actually spent at the stops that have both an arrival and a completion.
// Null until at least one stop has been finished — an average of nothing is not zero.
function averageStopMinutes(items) {
  const spans = (items ?? [])
    .filter((it) => it.arrivedAt && it.completedAt)
    .map((it) => (new Date(it.completedAt) - new Date(it.arrivedAt)) / 60000)
    .filter((m) => Number.isFinite(m) && m >= 0);
  if (!spans.length) return null;
  return Math.round(spans.reduce((a, b) => a + b, 0) / spans.length);
}

// { total, done, skipped, remaining, percent, elapsedMins, avgStopMins, etaFinish, index }
export function outingProgress(trip, items, now = Date.now()) {
  const ordered = orderStops(items);
  const total = ordered.length;
  const done = ordered.filter((it) => it.state === 'completed').length;
  const skipped = ordered.filter((it) => it.state === 'skipped').length;
  const remaining = ordered.filter((it) => it.state === 'upcoming' || it.state === 'current').length;

  // Settled = anything no longer ahead of you. Skipping is progress through the plan.
  const settled = done + skipped;
  const percent = total > 0 ? Math.round((settled / total) * 100) : 0;

  const startedAt = trip?.startedAt ? new Date(trip.startedAt).getTime() : null;
  const elapsedMins = startedAt ? Math.max(0, Math.round((now - startedAt) / 60000)) : null;

  const avgStopMins = averageStopMinutes(ordered);

  // Finish estimate only once we have a measured pace — otherwise it is invention.
  const etaFinish = avgStopMins != null && remaining > 0
    ? new Date(now + remaining * avgStopMins * 60000)
    : null;

  const cur = ordered.find((it) => it.state === 'current');
  const index = cur ? ordered.indexOf(cur) + 1 : (settled === total && total > 0 ? total : settled + 1);

  return { total, done, skipped, remaining, percent, elapsedMins, avgStopMins, etaFinish, index, ordered };
}

// Straight-line distance from the viewer to a stop's venue, in metres, or null.
export function distanceToStop(coords, stop) {
  if (!coords || stop?.lat == null || stop?.lng == null) return null;
  return haversineM(coords, { lat: stop.lat, lng: stop.lng });
}

// Plan distance: the sum of hops between consecutive located stops. A property of the
// itinerary, honest to show before anyone has moved.
export function plannedRouteMeters(items) {
  const pts = orderStops(items).filter((it) => it.lat != null && it.lng != null);
  if (pts.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const d = haversineM({ lat: pts[i - 1].lat, lng: pts[i - 1].lng }, { lat: pts[i].lat, lng: pts[i].lng });
    if (d == null) return null;
    sum += d;
  }
  return Math.round(sum);
}
