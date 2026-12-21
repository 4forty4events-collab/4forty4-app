import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { normalizeTrip } from './coordination/coordinationRepository';

// Birthdays between friends and surprise outings. Backed by migration
// 20261222130000_birthdays_and_surprise_outings (pending review). Until it is applied
// every read here reports `available: false` and the interface shows nothing: no empty
// sections, no settings that can't be saved.
//
// Privacy is the database's job (owner-only table, friends-only RPC, no year stored);
// this file never asks for more than day and month.

export const BIRTHDAY_WINDOW_DAYS = 14;

// Errors that mean "this database doesn't have the feature yet".
const MISSING = new Set(['PGRST202', 'PGRST205', '42P01', '42883', 'PGRST204', '42703']);
export const isMissing = (e) => !!e && (MISSING.has(e.code) || /does not exist|Could not find/i.test(e.message ?? ''));

// The person's own calendar date, not UTC: a birthday starts at their midnight.
export function localYmd(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Pure: is month/day a real calendar day (29 Feb allowed)?
export function validBirthday(month, day) {
  const m = Number(month); const d = Number(day);
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1) return false;
  return d <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
}

export async function fetchMyBirthday(userId) {
  const { data, error } = await supabase.from('birthdays').select('month, day, share_with, remind').eq('user_id', userId).maybeSingle();
  if (error) {
    if (isMissing(error)) return { available: false };
    throw error;
  }
  return { available: true, month: data?.month ?? null, day: data?.day ?? null, shareWith: data?.share_with ?? 'nobody', remind: data?.remind ?? true };
}

export async function saveMyBirthday(userId, { month, day, shareWith, remind }) {
  const row = { user_id: userId, updated_at: new Date().toISOString() };
  if (month !== undefined) { row.month = month; row.day = day; }
  if (shareWith !== undefined) row.share_with = shareWith;
  if (remind !== undefined) row.remind = remind;
  const { error } = await supabase.from('birthdays').upsert(row, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function fetchUpcomingBirthdays(days = BIRTHDAY_WINDOW_DAYS) {
  const { data, error } = await supabase.rpc('upcoming_friend_birthdays', { p_today: localYmd(), p_days: days });
  if (error) {
    if (isMissing(error)) return { available: false, people: [] };
    throw error;
  }
  return {
    available: true,
    people: (data ?? []).map((r) => ({ id: r.user_id, name: r.full_name ?? null, avatarUrl: r.avatar_url ?? null, onDate: r.on_date, daysUntil: Number(r.days_until) })),
  };
}

export async function createSurpriseOuting({ honoreeId, title, date, market, occasion = 'birthday' }) {
  const { data, error } = await supabase.rpc('create_surprise_outing', { p_honoree: honoreeId, p_title: title, p_date: date ?? null, p_market: market ?? null, p_occasion: occasion });
  if (error) throw error;
  return normalizeTrip(Array.isArray(data) ? data[0] : data);
}

// Open version: the person it's for is on the outing from the start and gets the usual
// invitation.
export async function createCelebrationOuting({ honoreeId, title, date, market, occasion = 'birthday' }) {
  const { data, error } = await supabase.rpc('create_celebration_outing', { p_honoree: honoreeId, p_title: title, p_date: date ?? null, p_market: market ?? null, p_occasion: occasion });
  if (error) throw error;
  return normalizeTrip(Array.isArray(data) ? data[0] : data);
}

export async function revealSurprise(tripId) {
  const { error } = await supabase.rpc('reveal_surprise', { p_trip: tripId });
  if (error) throw error;
}

// ---- hooks ----------------------------------------------------------------------
export function useMyBirthday(userId) {
  return useQuery({ queryKey: ['birthday', userId], queryFn: () => fetchMyBirthday(userId), enabled: !!userId, staleTime: 5 * 60_000 });
}

export function useSaveMyBirthday(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch) => saveMyBirthday(userId, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['birthday', userId] }); qc.invalidateQueries({ queryKey: ['birthdaysAhead'] }); },
  });
}

export function useUpcomingBirthdays(userId) {
  return useQuery({ queryKey: ['birthdaysAhead', userId, localYmd()], queryFn: () => fetchUpcomingBirthdays(), enabled: !!userId, staleTime: 30 * 60_000 });
}

export function useCreateSurprise(userId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ surprise = true, ...args }) => (surprise ? createSurpriseOuting(args) : createCelebrationOuting(args)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['trips', userId] }),
  });
}

export function useRevealSurprise(tripId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => revealSurprise(tripId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] }); qc.invalidateQueries({ queryKey: ['trips'] }); },
  });
}

// Once per app open for a signed-in person: today's friend birthdays become notifications
// (the database makes it once per friend per year). Silent when the feature isn't there.
export function useBirthdayReminders(userId) {
  useEffect(() => {
    if (!userId) return;
    supabase.rpc('claim_birthday_reminders', { p_today: localYmd() }).then(() => {}, () => {});
  }, [userId]);
}
