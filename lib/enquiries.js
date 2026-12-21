import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';

// Enquiry history. Recorded BEFORE the business's channel opens, so leaving the app for
// WhatsApp never loses it. Kept in the `enquiries` table once that migration is applied
// (pending review); until then, on this device. The status is the person's own record of
// what the business replied: Purday never marks anything confirmed by itself.

const MISSING = new Set(['PGRST202', 'PGRST205', '42P01', '42883']);
const missing = (e) => !!e && (MISSING.has(e.code) || /does not exist|Could not find/i.test(e.message ?? ''));
const key = (userId) => `purday.enquiries.v1:${userId ?? 'guest'}`;
let remote = null; // null unknown, true table exists, false not yet

async function readLocal(userId) {
  try { return JSON.parse((await AsyncStorage.getItem(key(userId))) ?? '[]'); } catch { return []; }
}
async function writeLocal(userId, list) {
  try { await AsyncStorage.setItem(key(userId), JSON.stringify(list.slice(0, 200))); } catch { /* storage full: history is best effort */ }
}

const fromRow = (r) => ({
  id: r.id, venueId: r.venue_id, venueName: r.venue_name, kind: r.kind, channel: r.channel,
  message: r.message, details: r.details ?? {}, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function listEnquiries(userId) {
  const local = await readLocal(userId);
  if (userId && remote !== false) {
    const { data, error } = await supabase.from('enquiries').select('*').order('created_at', { ascending: false }).limit(200);
    if (!error) { remote = true; return [...(data ?? []).map(fromRow), ...local.filter((l) => l.localOnly)]; }
    if (missing(error)) remote = false; else throw error;
  }
  return local;
}

export async function recordEnquiry(userId, e) {
  const now = new Date().toISOString();
  const row = { ...e, status: 'sent', createdAt: now, updatedAt: now };
  if (userId && remote !== false) {
    const { data, error } = await supabase.from('enquiries').insert({
      user_id: userId, venue_id: e.venueId ?? null, venue_name: e.venueName, kind: e.kind, channel: e.channel,
      message: e.message, details: e.details ?? {}, status: 'sent',
    }).select().single();
    if (!error) { remote = true; return fromRow(data); }
    if (missing(error)) remote = false; else throw error;
  }
  const saved = { ...row, id: `local-${Date.now().toString(36)}`, localOnly: true };
  await writeLocal(userId, [saved, ...(await readLocal(userId))]);
  return saved;
}

export async function setEnquiryStatus(userId, id, status) {
  if (String(id).startsWith('local-')) {
    const list = await readLocal(userId);
    await writeLocal(userId, list.map((x) => (x.id === id ? { ...x, status, updatedAt: new Date().toISOString() } : x)));
    return;
  }
  const { error } = await supabase.from('enquiries').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export const enquiriesStoredOnDevice = () => remote !== true;

export function useEnquiries(userId) {
  return useQuery({ queryKey: ['enquiries', userId ?? 'guest'], queryFn: () => listEnquiries(userId), staleTime: 30_000 });
}
export function useRecordEnquiry(userId) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (e) => recordEnquiry(userId, e), onSuccess: () => qc.invalidateQueries({ queryKey: ['enquiries', userId ?? 'guest'] }) });
}
export function useSetEnquiryStatus(userId) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ id, status }) => setEnquiryStatus(userId, id, status), onSuccess: () => qc.invalidateQueries({ queryKey: ['enquiries', userId ?? 'guest'] }) });
}
