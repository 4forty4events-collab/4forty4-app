import { supabase } from '../supabase';

// Safety, Security & Trust data-access layer. Framework-agnostic. Reporting +
// trust tiers (admin-gated via RPCs) + the read-heavy safety registry + the
// person-level visibility primitives (block / mute / restrict).
//
// A report "target" is { type: 'venue'|'event'|'organizer'|'post'|'user', id }.
//
// Nothing in the block/mute section below is a security boundary on its own. Every rule
// it expresses is ALSO enforced in the database (RLS policies + insert triggers, see
// 20260829120000_safety_visibility.sql), so a client that skipped these calls entirely
// would still be refused. What lives here is the UI's read of that same state.

const REASONS = ['scam', 'abuse', 'incorrect_details', 'safety', 'spam', 'other'];
const REPORT_STATUSES = ['pending', 'reviewing', 'actioned', 'dismissed'];
const TRUST_TIERS = ['standard', 'verified_citizen', 'community_guide'];
const REPORT_TARGETS = ['venue', 'event', 'organizer', 'post', 'user'];
export { REASONS, REPORT_STATUSES, TRUST_TIERS, REPORT_TARGETS };

// ---- normalizers -----------------------------------------------------------
export function normalizeReport(row) {
  return {
    id: row.id,
    reporterId: row.reporter_id,
    targetType: row.target_type,
    targetId: row.venue_id ?? row.event_id ?? row.organizer_id ?? row.post_id ?? row.reported_user_id,
    reason: row.reason,
    details: row.details ?? null,
    status: row.status,
    resolutionNote: row.resolution_note ?? null,
    handledAt: row.handled_at ?? null,
    market: row.market ?? null,
    createdAt: row.created_at,
  };
}

export function normalizeSafetyContact(row) {
  return {
    id: row.id,
    market: row.market,
    region: row.region ?? null,
    category: row.category,
    name: row.name,
    phone: row.phone,
    description: row.description ?? null,
    sortOrder: row.sort_order ?? 0,
  };
}

// ---- reporting -------------------------------------------------------------
export async function createReport(userId, target, { reason, details, market }) {
  if (!REASONS.includes(reason)) throw new Error('Invalid reason.');
  if (!REPORT_TARGETS.includes(target?.type)) throw new Error('Invalid report target.');
  const cols = { venue_id: null, event_id: null, organizer_id: null, post_id: null, reported_user_id: null };
  // A person's column is `reported_user_id`, not `user_id` — `user_id` on this table
  // would read as "the user who filed it", which is `reporter_id`.
  cols[target.type === 'user' ? 'reported_user_id' : `${target.type}_id`] = target.id;
  const { data, error } = await supabase.from('reports').insert({
    reporter_id: userId,
    target_type: target.type,
    ...cols,
    reason,
    details: details?.trim() || null,
    market: market ?? null,
  }).select('*').single();
  if (error) throw error;
  return normalizeReport(data);
}

// The caller's own reports (RLS scopes non-admins to their own rows).
export async function getMyReports(userId) {
  const { data, error } = await supabase.from('reports')
    .select('*').eq('reporter_id', userId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeReport);
}

// Admin moderation queue (RLS grants admins all rows; a non-admin gets only own).
export async function listReports({ status = null } = {}) {
  let q = supabase.from('reports').select('*').order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(normalizeReport);
}

// Admin status workflow (self-gates via is_admin() in the RPC).
export async function resolveReport(id, status, note = null) {
  if (!REPORT_STATUSES.includes(status)) throw new Error('Invalid status.');
  const { error } = await supabase.rpc('resolve_report', { p_id: id, p_status: status, p_note: note });
  if (error) throw error;
}

// ---- trust tiers -----------------------------------------------------------
// Admin-only (RPC self-gates); a DB trigger also blocks any non-admin change.
export async function setTrustTier(userId, tier) {
  if (!TRUST_TIERS.includes(tier)) throw new Error('Invalid tier.');
  const { error } = await supabase.rpc('set_trust_tier', { p_user: userId, p_tier: tier });
  if (error) throw error;
}

// Public trust display (id/name/avatar/tier only — private fields never exposed).
export async function getPublicProfile(userId) {
  const { data, error } = await supabase.from('public_profiles')
    .select('id, full_name, avatar_url, trust_tier').eq('id', userId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id, name: data.full_name ?? null, avatarUrl: data.avatar_url ?? null, trustTier: data.trust_tier ?? 'standard' };
}

// ---- safety registry -------------------------------------------------------
// Read-heavy, public (works for guests). Returns everything for a market ordered
// for display — ready to cache offline as one blob per market.
export async function getSafetyContacts(market, { region } = {}) {
  let q = supabase.from('safety_contacts').select('*').eq('market', market).eq('is_active', true);
  if (region) q = q.or(`region.eq.${region},region.is.null`);
  const { data, error } = await q.order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(normalizeSafetyContact);
}

// ---- visibility: block / mute / restrict ------------------------------------
// Three primitives of deliberately different strength (see the migration header):
//   block    symmetric and total — you vanish from each other
//   mute     one-directional and silent — their content leaves your feeds
//   restrict one-directional — mute, plus their comments on your posts are seen
//            only by them and you; their messages still arrive
//
// Every one of these is an RPC rather than a table write. The server has to do more
// than store a row: blocking also tears down the follow edges in both directions, and
// leaving that to the client would make the block cosmetic for as long as the follow
// survived.

export const MUTE_MODES = ['mute', 'restrict'];

export async function blockUser(targetId) {
  const { error } = await supabase.rpc('block_user', { p_user: targetId });
  if (error) throw error;
}

export async function unblockUser(targetId) {
  const { error } = await supabase.rpc('unblock_user', { p_user: targetId });
  if (error) throw error;
}

export async function muteUser(targetId, mode = 'mute') {
  if (!MUTE_MODES.includes(mode)) throw new Error('Invalid mute mode.');
  const { error } = await supabase.rpc('mute_user', { p_user: targetId, p_mode: mode });
  if (error) throw error;
}

export async function unmuteUser(targetId) {
  const { error } = await supabase.rpc('unmute_user', { p_user: targetId });
  if (error) throw error;
}

// The viewer's relationship to one person, in a single round trip so a profile screen
// can render its overflow menu without a waterfall.
//
// Note what this deliberately does NOT return: whether the OTHER person has blocked the
// viewer. That answer is withheld at the database too — user_blocks is unreadable by its
// subject — because "you have been blocked" is itself a piece of information a
// determined harasser can act on. Their content simply isn't there.
export async function fetchRelationship(targetId) {
  if (!targetId) return { blocked: false, muted: false, restricted: false, following: false };
  const { data, error } = await supabase.rpc('relationship_with', { p_user: targetId });
  if (error) throw error;
  return {
    blocked: !!data?.blocked,
    muted: !!data?.muted,
    restricted: !!data?.restricted,
    following: !!data?.following,
  };
}

// Everyone the viewer has hidden, for the Settings screen. `relation` is
// 'block' | 'mute' | 'restrict'.
export async function fetchHiddenPeople() {
  const { data, error } = await supabase.rpc('list_hidden_people');
  if (error) throw error;
  return (data ?? []).map((r) => ({
    userId: r.user_id,
    name: r.full_name ?? null,
    avatarUrl: r.avatar_url ?? null,
    relation: r.relation,
    createdAt: r.created_at,
  }));
}

// The set of user ids whose content should not appear in the viewer's feeds: blocks in
// both directions, plus mutes.
//
// The RLS policies already hide blocked authors from every table read, so this is NOT
// what makes blocking work — it exists because MUTES are deliberately not enforced in
// RLS (a muted person's own profile should still open normally when you visit it), and
// because client-side ranking runs over rows already in memory.
export async function fetchHiddenUserIds() {
  const { data, error } = await supabase.rpc('hidden_user_ids');
  if (error) throw error;
  return new Set(Array.isArray(data) ? data.filter(Boolean) : []);
}

// Report a person, and (by default) block them in the same server-side call — reporting
// someone is very often the same gesture as wanting them gone, and two round trips means
// the block can fail silently after the report has already succeeded.
export async function reportUser(targetId, { reason, details, market, block = true } = {}) {
  if (!REASONS.includes(reason)) throw new Error('Invalid reason.');
  const { data, error } = await supabase.rpc('report_and_block', {
    p_user: targetId,
    p_reason: reason,
    p_details: details?.trim() || null,
    p_market: market ?? null,
    p_block: block,
  });
  if (error) throw error;
  return data;
}
