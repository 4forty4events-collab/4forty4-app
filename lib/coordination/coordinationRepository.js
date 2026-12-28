import { supabase } from '../supabase';
import { knownPrice } from '../feed';
import { formatVenueTitle } from '../format';

// Coordination Engine data-access layer. Framework-agnostic, camelCase. Covers
// community place requests + collaborative trips (rooms, roster, itinerary, chat).
// Trip membership/permissions are enforced by RLS + SECURITY DEFINER RPCs; this
// layer is UX convenience, not the security boundary.

// ---- shared: hydrate display names from the public_profiles view -----------
async function hydrateNames(userIds) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from('public_profiles').select('id, full_name, avatar_url, trust_tier').in('id', ids);
  if (error) throw error;
  const map = new Map();
  (data ?? []).forEach((p) => map.set(p.id, { id: p.id, name: p.full_name ?? null, avatarUrl: p.avatar_url ?? null, trustTier: p.trust_tier ?? 'standard' }));
  return map;
}

// ---- normalizers -----------------------------------------------------------
export function normalizeVenueRequest(row) {
  return {
    id: row.id,
    submittedBy: row.submitted_by,
    name: row.name,
    description: row.description ?? null,
    suggestedCategory: row.suggested_category ?? null,
    status: row.status,
    adminNotes: row.admin_notes ?? null,
    market: row.market ?? null,
    createdAt: row.created_at,
  };
}

export function normalizeTrip(row) {
  return {
    id: row.id,
    title: row.title,
    market: row.market ?? null,
    startDate: row.start_date ?? null,
    endDate: row.end_date ?? null,
    createdBy: row.created_by,
    isPublic: row.is_public ?? false,
    // A surprise for someone (migration 20261222130000; absent columns read as an ordinary outing).
    honoreeId: row.honoree_id ?? null,
    isSurprise: !!row.is_surprise,
    occasion: row.occasion ?? null,
    budget: row.budget != null ? Number(row.budget) : null,
    currency: row.currency ?? 'DZD',
    status: row.status ?? 'active',
    // Live Outing Mode (Stage 6). outingProgress() computes elapsed time from startedAt;
    // without these two the live dashboard would render a permanent blank where the
    // clock should be, because the column exists but never reached the client.
    startedAt: row.started_at ?? null,
    endedAt: row.ended_at ?? null,
    createdAt: row.created_at,
  };
}

// One select for every trip_items read, so the live fields and the venue's contact
// details can never drift between the four call sites that fetch a stop.
// An event carries no geometry of its own, so it embeds its venue for the location and
// contact details — without this, event stops have no coordinates and cannot be
// navigated to or checked into from the client.
export const TRIP_ITEM_SELECT = '*, venue:venues(id, name, category, cover_image_url, price_per_person, price_estimated, menu_status, latitude, longitude, hours, contact_phone, contact_whatsapp, contact_instagram, google_maps_url, address), event:events(id, title, cover_image_url, price_per_person, venue:venues(latitude, longitude, hours, contact_phone, contact_whatsapp, contact_instagram, google_maps_url, address))';

export function normalizeTripItem(row) {
  const custom = row.custom_place ?? null;
  const target = row.venue ?? row.event ?? (custom ? { name: custom.name } : null);
  return {
    id: row.id,
    tripId: row.trip_id,
    kind: row.venue_id ? 'venue' : row.event_id ? 'event' : 'custom',
    targetId: row.venue_id ?? row.event_id ?? null,
    // PlanIt: a place the user typed in themselves. Shown as theirs, never as verified.
    customPlace: custom,
    role: row.role ?? 'primary',
    durationMins: row.duration_mins ?? null,
    estCost: row.est_cost != null ? Number(row.est_cost) : null,
    category: row.venue?.category ?? custom?.category ?? null,
    priceEstimated: false,
    dayDate: row.day_date ?? null,
    startTime: row.start_time ?? null,        // "HH:MM" | null
    sortOrder: row.sort_order ?? 0,
    note: row.note ?? null,
    addedBy: row.added_by ?? null,
    title: formatVenueTitle(target?.name ?? target?.title ?? null),
    coverImageUrl: target?.cover_image_url ?? null,
    pricePerPerson: knownPrice(target) != null && !['manual', 'scraped'].includes(target.menu_status) ? /* a menu's cheapest line is not a visit's cost */ Number(target.price_per_person) : null, // a category guess is not a price (lib/feed knownPrice)
    // Live Outing Mode (Stage 6): where this stop is in the run of the day, and the
    // venue's own contact details so the stop card can act rather than just describe.
    state: row.state ?? 'upcoming',
    arrivedAt: row.arrived_at ?? null,
    completedAt: row.completed_at ?? null,
    checkinVerified: !!row.checkin_verified,
    ...(() => {
      // A venue stop carries these directly; an event stop borrows its venue's.
      const place = row.venue ?? row.event?.venue ?? null;
      if (!place && custom) {
        // User-supplied details: displayed, labelled as theirs, never used to verify.
        return {
          lat: Number.isFinite(custom.lat) ? custom.lat : null,
          lng: Number.isFinite(custom.lng) ? custom.lng : null,
          hours: null,
          phone: custom.phone ?? null,
          whatsapp: null,
          instagram: null,
          website: custom.website ?? null,
          googleMapsUrl: null,
          address: custom.address ?? null,
        };
      }
      return {
        lat: place?.latitude ?? null,
        lng: place?.longitude ?? null,
        hours: place?.hours ?? null,
        phone: place?.contact_phone ?? null,
        whatsapp: place?.contact_whatsapp ?? null,
        instagram: place?.contact_instagram ?? null,
        website: null,
        googleMapsUrl: place?.google_maps_url ?? null,
        address: place?.address ?? null,
      };
    })(),
    createdAt: row.created_at,
  };
}

export function normalizeTripMessage(row, authors) {
  return {
    id: row.id,
    tripId: row.trip_id,
    userId: row.user_id,
    author: row.user_id ? (authors?.get(row.user_id) ?? { id: row.user_id, name: null }) : null,
    body: row.body ?? null,
    isAiResponse: !!row.is_ai_response,
    payload: row.payload ?? null,
    venueIds: Array.isArray(row.venue_ids) ? row.venue_ids : [],
    replyTo: row.reply_to ?? null,
    voiceId: row.voice_note_id ?? null,
    photoId: row.photo_id ?? null,
    editedAt: row.edited_at ?? null,
    pinnedAt: row.pinned_at ?? null,
    createdAt: row.created_at,
  };
}

const REQUEST_COLS = 'id, submitted_by, name, description, suggested_category, status, admin_notes, market, created_at';

// ---- community place requests ----------------------------------------------
export async function requestPlace(userId, { name, description, suggestedCategory, lat, lng, market }) {
  const row = {
    submitted_by: userId,
    name: name.trim(),
    description: description?.trim() || null,
    suggested_category: suggestedCategory ?? null,
    market: market ?? null,
  };
  if (lat != null && lng != null) row.coordinates = `SRID=4326;POINT(${lng} ${lat})`;
  const { data, error } = await supabase.from('venue_requests').insert(row).select(REQUEST_COLS).single();
  if (error) throw error;
  return normalizeVenueRequest(data);
}

export async function getMyVenueRequests(userId) {
  const { data, error } = await supabase.from('venue_requests')
    .select(REQUEST_COLS).eq('submitted_by', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeVenueRequest);
}

export async function listVenueRequests({ status = null } = {}) {
  let q = supabase.from('venue_requests').select(REQUEST_COLS).order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(normalizeVenueRequest);
}

export async function reviewVenueRequest(id, status, notes = null) {
  const { error } = await supabase.rpc('review_venue_request', { p_id: id, p_status: status, p_notes: notes });
  if (error) throw error;
}

// ---- calendar feed ---------------------------------------------------------
// Upcoming saved events (not yet ended) — powers the calendar grid alongside trips.
export async function getUpcomingSavedEvents(userId) {
  const { data, error } = await supabase.from('saved_items')
    .select('event:events(id, title, start_time, end_time, cover_image_url)')
    .eq('user_id', userId).not('event_id', 'is', null);
  if (error) throw error;
  const now = Date.now();
  return (data ?? [])
    .map((r) => r.event).filter(Boolean)
    .filter((e) => new Date(e.end_time ?? e.start_time).getTime() >= now)
    .map((e) => ({ id: e.id, title: e.title, startTime: e.start_time, endTime: e.end_time ?? null, coverImageUrl: e.cover_image_url ?? null }))
    .sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
}

// ---- collaborative trips ---------------------------------------------------
export async function createGroupTrip({ title, market, startDate, endDate, isPublic = false }) {
  const { data, error } = await supabase.rpc('create_group_trip', {
    p_title: title, p_market: market ?? null, p_start: startDate ?? null, p_end: endDate ?? null, p_public: isPublic,
  });
  if (error) throw error;
  return normalizeTrip(Array.isArray(data) ? data[0] : data);
}

// Trips I belong to, each tagged with my role (RLS scopes rows to my memberships).
export async function getMyTrips(userId) {
  const { data, error } = await supabase.from('trip_participants')
    .select('role, trip:collaborative_trips(*)').eq('user_id', userId);
  if (error) throw error;
  return (data ?? [])
    .filter((m) => m.trip)
    .map((m) => ({ ...normalizeTrip(m.trip), myRole: m.role }))
    .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''));
}

export async function addParticipant(tripId, userId, role = 'viewer') {
  const { error } = await supabase.rpc('add_trip_participant', { p_trip: tripId, p_user: userId, p_role: role });
  if (error) throw error;
}

export async function removeParticipant(tripId, userId) {
  const { error } = await supabase.from('trip_participants').delete().eq('trip_id', tripId).eq('user_id', userId);
  if (error) throw error;
}

// Going, or also allowed to edit the plan.
export async function setParticipantRole(tripId, userId, role) {
  const { error } = await supabase.from('trip_participants').update({ role }).eq('trip_id', tripId).eq('user_id', userId);
  if (error) throw error;
}

// The shared itinerary space: trip meta + roster (name-hydrated) + ordered stops.
export async function fetchTripItinerary(tripId) {
  const [{ data: trip, error: tErr }, { data: parts, error: pErr }, { data: items, error: iErr }] = await Promise.all([
    supabase.from('collaborative_trips').select('*').eq('id', tripId).maybeSingle(),
    supabase.from('trip_participants').select('user_id, role, added_at').eq('trip_id', tripId),
    supabase.from('trip_items')
      .select(TRIP_ITEM_SELECT)
      .eq('trip_id', tripId).order('day_date', { ascending: true }).order('sort_order', { ascending: true }),
  ]);
  if (tErr) throw tErr; if (pErr) throw pErr; if (iErr) throw iErr;

  const authors = await hydrateNames((parts ?? []).map((p) => p.user_id));
  return {
    trip: trip ? normalizeTrip(trip) : null,
    participants: (parts ?? []).map((p) => ({ userId: p.user_id, role: p.role, addedAt: p.added_at, ...(authors.get(p.user_id) ?? { name: null }) })),
    items: (items ?? []).map(normalizeTripItem),
  };
}

// Just the stops, one round trip, same select and order as fetchTripItinerary. Used to
// swap a just-saved PlanIt stop's placeholder for its real row without the full reload.
export async function fetchTripItems(tripId) {
  const { data, error } = await supabase.from('trip_items')
    .select(TRIP_ITEM_SELECT)
    .eq('trip_id', tripId).order('day_date', { ascending: true }).order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(normalizeTripItem);
}

export async function addTripItem(tripId, target, { dayDate = null, note = null, sortOrder = 0, addedBy = null } = {}) {
  const row = { trip_id: tripId, venue_id: null, event_id: null, day_date: dayDate, note, sort_order: sortOrder, added_by: addedBy };
  row[`${target.type}_id`] = target.id;
  const { data, error } = await supabase.from('trip_items')
    .insert(row).select(TRIP_ITEM_SELECT).single();
  if (error) throw error;
  return normalizeTripItem(data);
}

// Delete a pinned stop via the shared server path (remove_trip_item): it removes
// the row AND records the target in a system card's venue_ids, so the AI curator
// treats the removed place as excluded from now on — same path the curator uses
// for "remove X" chat messages.
export async function removeTripItem(itemId) {
  const { error } = await supabase.rpc('remove_trip_item', { p_item: itemId });
  if (error) throw error;
}

// Manual edit of a pinned stop (slot label via note, day, or sort order). Rides
// the trip_items "editor write" RLS (FOR ALL) — no RPC needed. Used by reorder
// (swap sort_order) and the edit-stop sheet.
export async function updateTripItem(itemId, { dayDate, note, sortOrder, startTime, role, durationMins, estCost } = {}) {
  const patch = {};
  if (role !== undefined) patch.role = role;
  if (durationMins !== undefined) patch.duration_mins = durationMins;
  if (estCost !== undefined) patch.est_cost = estCost;
  if (dayDate !== undefined) patch.day_date = dayDate;
  if (note !== undefined) patch.note = note;
  if (sortOrder !== undefined) patch.sort_order = sortOrder;
  if (startTime !== undefined) patch.start_time = startTime;
  if (Object.keys(patch).length === 0) return null;
  const { data, error } = await supabase.from('trip_items')
    .update(patch).eq('id', itemId)
    .select(TRIP_ITEM_SELECT).single();
  if (error) throw error;
  return normalizeTripItem(data);
}

// Reorder a set of stops by writing an explicit sequential sort_order to each.
// Renumbering (not a 2-row swap) is robust against duplicate sort_orders — single
// AI adds default to 0, so a plain swap could leave ties. Rides editor-write RLS.
export async function reorderTripItems(orderedItems) {
  for (const it of orderedItems) {
    const { error } = await supabase.from('trip_items').update({ sort_order: it.sortOrder }).eq('id', it.id);
    if (error) throw error;
  }
}

// Admin: delete an entire plan (children first, then trip) via the is_admin-gated
// RPC. FK-safe. Used behind the admin gate on the trip workspace.
export async function adminDeleteTrip(tripId) {
  const { error } = await supabase.rpc('admin_delete_trip', { p_trip: tripId });
  if (error) throw error;
}

// Catalog search for the manual "+ Add stop" / "Add to trip" browser: real venues
// in the trip's market, name-filtered, best-rated first. Non-stub only.
export async function searchVenuesForPicker(market, query, { limit = 30 } = {}) {
  let q = supabase.from('venues')
    .select('id, name, category, cover_image_url, city, rating, price_per_person, price_type, price_estimated')
    .eq('market', market).eq('is_stub', false)
    .order('rating', { ascending: false, nullsFirst: false })
    .limit(limit);
  const term = (query ?? '').trim();
  if (term) q = q.ilike('name', `%${term}%`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((v) => ({
    id: v.id, name: v.name, category: v.category ?? null,
    coverImageUrl: v.cover_image_url ?? null, city: v.city ?? null, rating: v.rating ?? null,
  }));
}

// Batch insert (full-day bundle). items: [{ target:{type,id}, dayDate, note, sortOrder }].
export async function addTripItems(tripId, items, addedBy = null) {
  const rows = items.map((it, i) => {
    const r = { trip_id: tripId, venue_id: null, event_id: null, day_date: it.dayDate ?? null, note: it.note ?? null, sort_order: it.sortOrder ?? i, added_by: addedBy };
    r[`${it.target.type}_id`] = it.target.id;
    // Optional timing (a planned route): only sent when given, so other callers are unchanged.
    if (it.startTime) r.start_time = it.startTime;
    if (it.durationMins) r.duration_mins = it.durationMins;
    return r;
  });
  const { data, error } = await supabase.from('trip_items')
    .insert(rows).select(TRIP_ITEM_SELECT);
  if (error) throw error;
  return (data ?? []).map(normalizeTripItem);
}

// ---- public blueprints -----------------------------------------------------
export async function setTripPublic(tripId, isPublic) {
  const { error } = await supabase.rpc('set_trip_public', { p_trip: tripId, p_public: isPublic });
  if (error) throw error;
}

export async function setTripBudget(tripId, budget, currency) {
  const { error } = await supabase.rpc('set_trip_budget', { p_trip: tripId, p_budget: budget, p_currency: currency ?? null });
  if (error) throw error;
}

export async function setTripStatus(tripId, status) {
  const { error } = await supabase.rpc('set_trip_status', { p_trip: tripId, p_status: status });
  if (error) throw error;
}

export async function fetchPublicTrips({ limit = 20 } = {}) {
  const { data, error } = await supabase.rpc('list_public_trips', { p_limit: limit });
  if (error) throw error;
  return (data ?? []).map((t) => ({ ...normalizeTrip(t), itemCount: Number(t.item_count ?? 0) }));
}

export async function cloneTrip(sourceTripId) {
  const { data, error } = await supabase.rpc('clone_trip', { p_source: sourceTripId });
  if (error) throw error;
  return normalizeTrip(Array.isArray(data) ? data[0] : data);
}

// ---- blueprints (public, cloneable, rateable outings) ----------------------
export async function fetchBlueprints({ market, limit = 30 } = {}) {
  const { data, error } = await supabase.rpc('list_blueprints', { p_market: market ?? null, p_limit: limit });
  if (error) throw error;
  return (data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    market: t.market ?? null,
    startDate: t.start_date ?? null,
    endDate: t.end_date ?? null,
    createdBy: t.created_by,
    itemCount: Number(t.item_count ?? 0),
    ratingAvg: Number(t.rating_avg ?? 0),
    ratingCount: Number(t.rating_count ?? 0),
    cloneCount: Number(t.clone_count ?? 0),
    cover: t.cover_url ?? null,
    creatorName: t.creator_name ?? null,
    creatorAvatar: t.creator_avatar ?? null,
  }));
}

export async function rateBlueprint(tripId, stars) {
  const { error } = await supabase.rpc('rate_blueprint', { p_trip: tripId, p_stars: stars });
  if (error) throw error;
}

// Best-effort clone counter — a failure here must never block the clone itself.
export async function bumpBlueprintClone(tripId) {
  await supabase.rpc('bump_blueprint_clone', { p_trip: tripId }).then(() => {}).catch(() => {});
}


// Admin: paste a social post into the external_itineraries RAG source.
export async function adminIngestItinerary({ market, body, handle, url, locationText }) {
  const { data, error } = await supabase.rpc('admin_ingest_external_itinerary', {
    p_market: market, p_body: body, p_handle: handle ?? null, p_url: url ?? null, p_location_text: locationText ?? null,
  });
  if (error) throw error;
  return data;
}

// ---- trip chat -------------------------------------------------------------
export async function sendTripMessage(tripId, userId, { body, payload = null, replyTo = null }) {
  const { data, error } = await supabase.from('trip_messages')
    .insert({ trip_id: tripId, user_id: userId, body: body?.trim() || null, payload, reply_to: replyTo, is_ai_response: false })
    .select('*').single();
  if (error) throw error;
  return normalizeTripMessage(data);
}

export async function fetchTripMessages(tripId, { limit = 50 } = {}) {
  const { data, error } = await supabase.from('trip_messages')
    .select('*').eq('trip_id', tripId).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  const rows = (data ?? []).reverse(); // chronological for display
  const ids = rows.map((r) => r.id);
  const [authors, reactions] = await Promise.all([
    hydrateNames(rows.map((r) => r.user_id)),
    ids.length
      ? supabase.from('trip_message_reactions').select('message_id, user_id, emoji').in('message_id', ids)
      : Promise.resolve({ data: [] }),
  ]);
  // Reactions are a nicety: if the read fails the chat still renders, just without them.
  const me = (await supabase.auth.getSession()).data?.session?.user?.id ?? null; // local, no network
  const byMsg = new Map();
  (reactions?.data ?? []).forEach((r) => {
    if (!byMsg.has(r.message_id)) byMsg.set(r.message_id, new Map());
    const m = byMsg.get(r.message_id);
    const cur = m.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
    cur.count += 1;
    if (r.user_id === me) cur.mine = true;
    m.set(r.emoji, cur);
  });
  return rows.map((r) => ({
    ...normalizeTripMessage(r, authors),
    reactions: Array.from(byMsg.get(r.id)?.values() ?? []),
  }));
}

// My own message, for everyone. RLS allows nobody else's.
export async function deleteTripMessage(messageId) {
  const { error } = await supabase.from('trip_messages').delete().eq('id', messageId);
  if (error) throw error;
}

// The fixed set the table's CHECK allows — keep in sync with trip_message_reactions.
export const CHAT_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];

export async function toggleTripReaction(messageId, userId, emoji, on) {
  if (on) {
    const { error } = await supabase.from('trip_message_reactions')
      .insert({ message_id: messageId, user_id: userId, emoji });
    if (error && error.code !== '23505') throw error; // already reacted = fine
    return;
  }
  const { error } = await supabase.from('trip_message_reactions')
    .delete().eq('message_id', messageId).eq('user_id', userId).eq('emoji', emoji);
  if (error) throw error;
}

// Owner/editor only — enforced by pin_trip_message(), not by hiding a button.
export async function pinTripMessage(messageId, pin) {
  const { error } = await supabase.rpc('pin_trip_message', { p_message: messageId, p_pin: !!pin });
  if (error) throw error;
}

// Read markers. "Seen by" is derived from these rows only — never inferred.
export async function markTripChatRead(tripId, userId) {
  const { error } = await supabase.from('trip_chat_reads')
    .upsert({ trip_id: tripId, user_id: userId, last_read_at: new Date().toISOString() }, { onConflict: 'trip_id,user_id' });
  if (error) throw error;
}

// Muted: no notification for new messages and no ringing for its calls. Only I can see it.
export async function fetchChatMuted(tripId) {
  const { data, error } = await supabase.from('trip_chat_mutes').select('trip_id').eq('trip_id', tripId);
  if (error) throw error;
  return data.length > 0;
}
export async function setChatMuted(tripId, userId, on) {
  const { error } = on ? await supabase.from('trip_chat_mutes').insert({ trip_id: tripId, user_id: userId })
    : await supabase.from('trip_chat_mutes').delete().eq('trip_id', tripId).eq('user_id', userId);
  if (error && error.code !== '23505') throw error;
}

export async function fetchTripChatReads(tripId) {
  const { data, error } = await supabase.from('trip_chat_reads')
    .select('user_id, last_read_at').eq('trip_id', tripId);
  if (error) throw error;
  return (data ?? []).map((r) => ({ userId: r.user_id, lastReadAt: r.last_read_at }));
}

// ---- Outing money (record-keeping only; nothing here moves money) ------------------
export async function fetchTripExpenses(tripId) {
  const { data, error } = await supabase
    .from('trip_expenses')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function addTripExpense(tripId, { title, amountMinor, currency, paidBy, splitAmong, tripItemId = null }) {
  const { data, error } = await supabase
    .from('trip_expenses')
    .insert({
      trip_id: tripId,
      title: String(title).trim(),
      amount_minor: amountMinor,
      currency,
      paid_by: paidBy,
      split_among: splitAmong,
      trip_item_id: tripItemId,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTripExpense(expenseId) {
  const { error } = await supabase.from('trip_expenses').delete().eq('id', expenseId);
  if (error) throw error;
}
