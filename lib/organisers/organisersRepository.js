import { supabase } from '../supabase';
import { normalizeEvent } from '../feed';
import { eventBucket } from '../events/status';

export const PAGE = 40;
// Directory groups: what a visitor would call them, not the database's kinds.
export const GROUPS = { all: null, agency: ['agency'], ticketing: ['ticketing'], culture: ['venue', 'public_body', 'fair', 'promoter', 'association', 'club'], listing: ['listing'], trips: null };
const shape = (o) => ({ id: o.id, market: o.market, name: o.name, kind: o.kind, city: o.city, website: o.website, instagram: o.instagram, facebook: o.facebook, phone: o.phone, venueIds: o.venue_ids ?? [], tripsTo: o.trips_to ?? [], scanUrls: o.scan_urls ?? [], status: o.status, lastCheckedAt: o.last_checked_at, lastResult: o.last_result });
const like = (t) => `%${t.replace(/[%_\\,()"]/g, ' ').trim()}%`;

export async function listOrganisers({ market, group = 'all', text = '', page = 0, admin = false }) {
  let q = supabase.from('organiser_directory').select('*', { count: 'exact' }).eq('market', market);
  if (!admin) q = q.eq('status', 'listed'); else q = q.neq('status', 'hidden');
  if (GROUPS[group]) q = q.in('kind', GROUPS[group]);
  if (group === 'trips') q = q.neq('trips_to', '{}');
  if (text.trim()) q = q.or(`name.ilike."${like(text)}",city.ilike."${like(text)}"`);
  if (admin) q = q.order('last_checked_at', { ascending: true, nullsFirst: false });
  const { data, error, count } = await q.order('name').order('id').range(page * PAGE, page * PAGE + PAGE - 1);
  if (error) throw error;
  return { rows: (data ?? []).map(shape), total: count ?? 0 };
}
// What is coming up at one place: outings that go there and events it holds.
export async function eventsAt(venueId) {
  const { data, error } = await supabase.from('events').select('*, venues(name)').eq('venue_id', venueId).gte('visible_until', new Date().toISOString()).order('start_time').limit(6); if (error) throw error; return data.map(normalizeEvent).filter((e) => eventBucket(e) != null);
}
export async function getOrganiser(id) {
  const { data, error } = await supabase.from('organiser_directory').select('*').eq('id', id).maybeSingle(); if (error) throw error; if (!data) return null;
  const now = new Date().toISOString(); const of = () => supabase.from('events').select('*, venues(name)').eq('organiser_id', id);
  const [ev, old] = await Promise.all([of().gte('visible_until', now).order('start_time').limit(50), of().lt('visible_until', now).order('start_time', { ascending: false }).limit(12)]); if (ev.error || old.error) throw ev.error ?? old.error;
  return { ...shape(data), events: ev.data.map(normalizeEvent).filter((e) => eventBucket(e) != null), past: old.data.map(normalizeEvent) };
}

// --- admin: finding events -------------------------------------------------------------
async function call(body) {
  const { data, error } = await supabase.functions.invoke('harvest-events', { body });
  if (error) { let code = null; try { code = (await error.context.json()).error; } catch { /* no body */ } throw new Error(code ?? 'unreachable'); }
  return data;
}
export const scanOrganisers = (organiserIds) => call({ action: 'scan', organiserIds });
export const refreshEvents = () => call({ action: 'refresh' });
export async function listFinds({ market, state = 'pending' }) {
  const today = new Date(Date.now() + 3600e3).toISOString().slice(0, 10);
  let q = supabase.from('event_finds').select('*, organiser:organiser_directory(name, kind), event:events(title, start_time, status, price)').eq('market', market).eq('state', state);
  // what has already finished isn't worth anyone's time
  if (state === 'pending') q = q.or(`end_date.gte.${today},and(end_date.is.null,start_date.gte.${today})`);
  const { data, error } = await q.order('start_date').limit(500); if (error) throw error; return data ?? [];
}
export async function listScans() { const { data, error } = await supabase.from('event_scans').select('*').order('started_at', { ascending: false }).limit(30); if (error) throw error; return data ?? []; }
export async function publishFinds(ids) { const { data, error } = await supabase.rpc('publish_finds', { p_items: ids }); if (error) throw error; return data ?? []; }
export async function setFindState(ids, state) { const { error } = await supabase.from('event_finds').update({ state, reviewed_at: new Date().toISOString() }).in('id', ids).neq('state', 'published'); if (error) throw error; }
export async function editFind(id, patch) { const { error } = await supabase.from('event_finds').update(patch).eq('id', id); if (error) throw error; }
export async function addOrganiser(o) { const { data, error } = await supabase.from('organiser_directory').insert(o).select('id').single(); if (error) throw error; return data.id; }
export async function setOrganiserStatus(id, status) { const { error } = await supabase.from('organiser_directory').update({ status }).eq('id', id); if (error) throw error; }
// The two switches of the scheduled finder. null while its table isn't there yet: no switch shown.
export async function getFinderSettings() { const { data, error } = await supabase.from('harvest_settings').select('enabled, auto_publish').maybeSingle(); return error ? null : data; }
export async function setFinderSettings(patch) { const { error } = await supabase.from('harvest_settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', true); if (error) throw error; }
