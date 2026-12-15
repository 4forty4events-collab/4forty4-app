// Saves for people who haven't signed in yet. A guest can heart or wishlist a place
// and it stays on this device; on sign-in everything is copied into the account
// (mergeGuestSaves, called from SessionProvider) and the device list is cleared, so
// nothing is lost and nothing is duplicated.
//
// Nothing personal is stored: only listing ids, which list, and when.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setSaveList, resolveSavedRows } from './saves';

const KEY = 'purday.guestSaves.v1';

export async function getGuestSaves() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((s) => s && s.id && (s.kind === 'venue' || s.kind === 'event')) : [];
  } catch { return []; }
}

async function write(list) {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage blocked: stays in memory only */ }
}

// 'favorite' | 'wishlist' | null
export async function getGuestSaveList(kind, id) {
  const hit = (await getGuestSaves()).find((s) => s.kind === kind && s.id === id);
  return hit ? hit.list : null;
}

// list = null removes it.
export async function setGuestSave(kind, id, list) {
  const rest = (await getGuestSaves()).filter((s) => !(s.kind === kind && s.id === id));
  await write(list ? [{ kind, id, list, savedAt: new Date().toISOString() }, ...rest] : rest);
}

// Saved tab for guests: the same FeedItems the account list shows, newest first.
export async function fetchGuestSavedItems(normalizeVenue, normalizeEvent, { list } = {}) {
  const saves = (await getGuestSaves()).filter((s) => !list || s.list === list);
  const rows = saves.map((s) => ({ venue_id: s.kind === 'venue' ? s.id : null, event_id: s.kind === 'event' ? s.id : null, pinned: false }));
  return resolveSavedRows(rows, normalizeVenue, normalizeEvent);
}

// Copy device saves into the signed-in account, then clear them. Items that fail to
// copy stay on the device for the next attempt. Returns how many were copied.
export async function mergeGuestSaves(userId) {
  if (!userId) return 0;
  const saves = await getGuestSaves();
  if (!saves.length) return 0;
  const failed = [];
  for (const s of [...saves].reverse()) { // oldest first, so the newest ends up newest
    try { await setSaveList(userId, s.kind, s.id, s.list); } catch { failed.push(s); }
  }
  await write(failed);
  return saves.length - failed.length;
}
