import { appError } from '../i18n/errors';
import { supabase } from '../supabase';
import { knownPrice } from '../feed';
import { formatVenueTitle } from '../format';
import { fetchDiscoverPage } from '../discovery/repositories/discoveryRepository';

// PlanIt data layer. Writes that must be atomic (switching a stop, applying a scenario,
// cancelling/reopening) are RPCs; simple field edits ride the existing trip_items
// "editor write" RLS. RLS + SECURITY DEFINER RPCs are the security boundary — nothing
// here is trusted to enforce who may edit.

const ALT_SELECT = 'id, item_id, trip_id, venue_id, event_id, custom_place, rank, note, created_at, '
  + 'venue:venues(id, name, category, cover_image_url, price_per_person, price_estimated, latitude, longitude, hours), '
  + 'event:events(id, title, cover_image_url, price_per_person, venue:venues(latitude, longitude, hours))';

export function normalizeAlternative(row) {
  const custom = row.custom_place ?? null;
  const place = row.venue ?? row.event?.venue ?? null;
  return {
    id: row.id,
    itemId: row.item_id,
    tripId: row.trip_id,
    kind: row.venue_id ? 'venue' : row.event_id ? 'event' : 'custom',
    targetId: row.venue_id ?? row.event_id ?? null,
    customPlace: custom,
    title: formatVenueTitle(row.venue?.name ?? row.event?.title ?? custom?.name ?? null),
    category: row.venue?.category ?? custom?.category ?? null,
    coverImageUrl: row.venue?.cover_image_url ?? row.event?.cover_image_url ?? null,
    pricePerPerson: knownPrice(row.venue ?? row.event) != null ? Number((row.venue ?? row.event).price_per_person) : null,
    priceEstimated: false,
    estCost: custom?.est_cost != null ? Number(custom.est_cost) : null,
    lat: place?.latitude ?? (Number.isFinite(custom?.lat) ? custom.lat : null),
    lng: place?.longitude ?? (Number.isFinite(custom?.lng) ? custom.lng : null),
    hours: place?.hours ?? null,
    rank: row.rank ?? 0,
    note: row.note ?? null,
    createdAt: row.created_at,
  };
}

// Every backup for every stop of a trip, in one read — the itinerary shows a count on
// each card, so per-stop fetches would be N round trips.
export async function fetchTripAlternatives(tripId) {
  const { data, error } = await supabase.from('trip_item_alternatives')
    .select(ALT_SELECT).eq('trip_id', tripId).order('rank').order('created_at');
  if (error) throw error;
  return (data ?? []).map(normalizeAlternative);
}

// target: { type: 'venue'|'event', id } | { type: 'custom', place: {...} }
export async function addAlternative(itemId, target, { rank = 0, note = null } = {}) {
  const row = { item_id: itemId, rank, note, venue_id: null, event_id: null, custom_place: null };
  if (target.type === 'custom') row.custom_place = sanitizeCustomPlace(target.place);
  else row[`${target.type}_id`] = target.id;
  // trip_id is filled server-side from the stop by trigger; sent only to satisfy NOT NULL
  // typing in PostgREST, and overwritten.
  const { data: it, error: iErr } = await supabase.from('trip_items').select('trip_id').eq('id', itemId).single();
  if (iErr) throw iErr;
  row.trip_id = it.trip_id;
  const { data, error } = await supabase.from('trip_item_alternatives').insert(row).select(ALT_SELECT).single();
  if (error) {
    if (error.code === '23505') throw appError('err.altDuplicate', 'That place is already a backup for this stop.');
    throw error;
  }
  return normalizeAlternative(data);
}

// Removes the ASSOCIATION only. The venue/event row is shared catalog data and is never
// touched (the FK is from the backup to the place, not the other way round).
export async function removeAlternative(altId) {
  const { error } = await supabase.from('trip_item_alternatives').delete().eq('id', altId);
  if (error) throw error;
}

export async function switchToAlternative(itemId, altId, keepOriginal = true) {
  const { data, error } = await supabase.rpc('switch_trip_item', { p_item: itemId, p_alt: altId, p_keep_original: keepOriginal });
  if (error) throw error;
  return data;
}

export async function cancelStop(itemId) {
  const { error } = await supabase.rpc('cancel_stop', { p_item: itemId });
  if (error) throw error;
}

export async function reopenStop(itemId) {
  const { error } = await supabase.rpc('reopen_stop', { p_item: itemId });
  if (error) throw error;
}

export async function fetchPlanVersion(tripId) {
  const { data, error } = await supabase.from('collaborative_trips').select('plan_version').eq('id', tripId).single();
  if (error) throw error;
  return data?.plan_version ?? 0;
}

// Apply a previewed scenario. The server refuses it whole if the plan moved on since
// `baseVersion` — a scenario never overwrites edits it did not see.
export async function applyPlanChanges(tripId, baseVersion, ops) {
  const { data, error } = await supabase.rpc('apply_plan_changes', { p_trip: tripId, p_base_version: baseVersion, p_ops: ops });
  if (error) {
    if (/stale scenario/i.test(error.message)) {
      throw appError('whatif.staleBody', 'Someone changed this plan while you were exploring. Review the latest version and try again.', { code: 'STALE' });
    }
    throw error;
  }
  return data;
}

// A place the user knows about that isn't in Purday. Only plain display fields survive;
// nothing here is ever treated as verified.
export function sanitizeCustomPlace(p) {
  const s = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
  const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const name = s(p?.name, 120);
  if (!name) throw appError('err.placeName', 'A place needs a name.');
  let website = s(p?.website, 300);
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  return {
    name,
    category: s(p?.category, 40),
    address: s(p?.address, 200),
    notes: s(p?.notes, 280),
    phone: s(p?.phone, 40),
    website,
    est_cost: num(p?.estCost) != null && num(p.estCost) >= 0 ? num(p.estCost) : null,
    user_entered: true,
  };
}

// Add a place the user typed in, as a stop.
export async function addCustomStop(tripId, place, { sortOrder = 0, dayDate = null, startTime = null, role = 'primary', addedBy = null } = {}) {
  const clean = sanitizeCustomPlace(place);
  const { data, error } = await supabase.from('trip_items').insert({
    trip_id: tripId, custom_place: clean, est_cost: clean.est_cost, sort_order: sortOrder,
    day_date: dayDate, start_time: startTime, role, added_by: addedBy,
  }).select('id').single();
  if (error) throw error;
  return data;
}

// Add a catalog place as a stop with a role and a placement.
export async function addPlacedStop(tripId, target, { sortOrder = 0, dayDate = null, startTime = null, role = 'primary', addedBy = null } = {}) {
  const row = {
    trip_id: tripId, venue_id: null, event_id: null, sort_order: sortOrder, day_date: dayDate,
    start_time: startTime, role, added_by: addedBy,
  };
  row[`${target.type}_id`] = target.id;
  const { data, error } = await supabase.from('trip_items').insert(row).select('id').single();
  if (error) throw error;
  return data;
}

// ---------------------------------------------------------------- alternatives search
// Real catalog places near a stop, via the same `discover` RPC the rest of the app uses.
// `mode` shapes the query; filtering for "cheaper" happens against real listed prices and
// drops anything unpriced rather than assuming it is cheap.
export const ALT_MODES = [
  { id: 'similar', label: 'Similar nearby' },
  { id: 'cheaper', label: 'Cheaper' },
  { id: 'closer', label: 'Closer' },
  { id: 'indoor', label: 'Indoors' },
  { id: 'culture', label: 'Something cultural' },
  { id: 'relax', label: 'More relaxing' },
  { id: 'food', label: 'Food instead' },
];

const MODE_CATEGORIES = {
  indoor: ['culture', 'entertainment', 'shopping', 'wellness', 'cafe', 'restaurant'],
  culture: ['culture', 'tourism'],
  relax: ['wellness', 'cafe', 'outdoor'],
  food: ['restaurant', 'cafe'],
};

export async function searchAlternatives({ market, stop, mode = 'similar', excludeIds = [], limit = 12 }) {
  const near = stop?.lat != null ? { lat: stop.lat, lng: stop.lng, radiusM: mode === 'closer' ? 1500 : 5000 } : null;
  const categories = MODE_CATEGORIES[mode] ?? (stop?.category ? [stop.category] : null);
  const { items } = await fetchDiscoverPage({
    market,
    near,
    categories,
    kinds: ['venue'],
    sort: near ? 'distance' : 'recent',
    limit: 40,
  });
  const exclude = new Set([stop?.targetId, ...excludeIds].filter(Boolean));
  let out = items.filter((v) => !exclude.has(v.id));
  if (mode === 'cheaper') {
    const cur = stop?.estCost ?? stop?.pricePerPerson ?? null;
    out = cur == null ? [] : out.filter((v) => v.pricePerPerson != null && Number(v.pricePerPerson) < cur)
      .sort((a, b) => Number(a.pricePerPerson) - Number(b.pricePerPerson));
  }
  return { items: out.slice(0, limit), needsPrice: mode === 'cheaper' && (stop?.estCost ?? stop?.pricePerPerson) == null, hasLocation: !!near };
}

// A discover FeedItem in the shape the scenario maths and the stop card read.
export function listingAsStop(v) {
  return {
    kind: v.kind ?? 'venue',
    targetId: v.id,
    title: v.title,
    category: v.category ?? null,
    coverImageUrl: v.imageUrl ?? null,
    pricePerPerson: v.pricePerPerson != null ? Number(v.pricePerPerson) : null,
    priceEstimated: !!v.priceEstimated,
    lat: v.latitude ?? null,
    lng: v.longitude ?? null,
    hours: v.hours ?? null,
    distanceM: v.distanceM ?? null,
  };
}
