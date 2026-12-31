// What this device's Discover has shown lately and what was opened from it, so the same places do
// not come back every day. A place id and a day, nothing else; it stays on the device and is never
// sent anywhere. Not kept while personalised suggestions are switched off.
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'purday.shown.v1'; const DAYS = 10; const MAX = 500;
let mem = null; let loading = null; let writer = null; const subs = new Set();
const fresh = () => ({ seed: Math.random().toString(36).slice(2, 8), seen: {}, opened: {} });
const tell = () => subs.forEach((f) => f());
function load() {
  loading ??= AsyncStorage.getItem(KEY).then((s) => JSON.parse(s || 'null')).catch(() => null).then((m) => { mem = m && typeof m === 'object' && m.seen && m.opened ? m : fresh(); tell(); });
  return loading;
}
function save() { clearTimeout(writer); writer = setTimeout(() => { AsyncStorage.setItem(KEY, JSON.stringify(mem)).catch(() => {}); }, 800); }
const cut = (today) => new Date(Date.parse(`${today}T00:00:00Z`) - DAYS * 864e5).toISOString().slice(0, 10);

export function noteShown(ids, today) {
  if (!mem || !ids?.length) return; const from = cut(today); let changed = false;
  for (const id of ids) { const d = mem.seen[id] ?? []; if (d.includes(today)) continue; mem.seen[id] = [...d.filter((x) => x >= from), today]; changed = true; }
  if (!changed) return; const rows = Object.entries(mem.seen).filter(([, d]) => d[d.length - 1] >= from).sort((a, b) => (a[1][a[1].length - 1] < b[1][b[1].length - 1] ? 1 : -1)).slice(0, MAX); mem.seen = Object.fromEntries(rows); save(); // today's own list never moves because it was looked at
}
export function noteOpened(id, today) { if (!mem || !id) return; mem.opened = Object.fromEntries([[id, today], ...Object.entries(mem.opened).filter(([k]) => k !== id)].slice(0, 80)); save(); }
// Places put in a plan here lately: the next plan leans to others when they are as good.
export async function plannedLately(today) { await load(); const from = cut(today); return new Set(Object.entries(mem.planned ?? {}).filter(([, d]) => d >= from).map(([id]) => id)); }
export function notePlanned(ids, today) { if (!mem || !ids?.length) return; mem.planned = Object.fromEntries([...ids.map((id) => [id, today]), ...Object.entries(mem.planned ?? {}).filter(([k]) => !ids.includes(k))].slice(0, 60)); save(); }
export async function forgetShown() { mem = fresh(); tell(); try { await AsyncStorage.removeItem(KEY); } catch { /* nothing stored */ } }
// null until read, so the screen is composed once, with what it should know.
export function useShown() { useEffect(() => { load(); }, []); return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => mem, () => mem); }
