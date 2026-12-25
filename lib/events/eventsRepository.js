import { supabase } from '../supabase';
import { normalizeEvent } from '../feed';
import { eventBucket, hiddenReason } from './status';

// The one place that asks "which events are still on?". The end rule itself lives in
// status.js; this only narrows the request: anything with a known end still ahead, or that
// started recently enough to be a long event still running.
const LONGEST_DAYS = 60;
export function stillOnFilter(now = Date.now()) {
  const from = new Date(now - LONGEST_DAYS * 86400e3).toISOString();
  return `end_time.gt.${new Date(now).toISOString()},and(end_time.is.null,start_time.gt.${from})`;
}

async function fetchCurrent(market) {
  const { data, error } = await supabase.from('events').select('*, venues(name)')
    .eq('market', market).or(stillOnFilter()).order('start_time', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...normalizeEvent(r), isFeatured: !!r.is_featured }));
}

// The public programme: dated, not over.
export async function fetchProgramme(market) {
  return (await fetchCurrent(market)).filter((e) => eventBucket(e) != null);
}

// For the people who manage it: also what the public can't see, and why (undated events).
export async function fetchManagedEvents(market) {
  const [current, undated] = await Promise.all([
    fetchCurrent(market),
    supabase.from('events').select('*, venues(name)').eq('market', market).is('start_time', null).order('created_at', { ascending: false }),
  ]);
  if (undated.error) throw undated.error;
  return [...undated.data.map(normalizeEvent), ...current.filter((e) => hiddenReason(e) == null)];
}
