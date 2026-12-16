// Places a GUEST opened, kept on this device only so their suggestions can improve
// before they have an account. Nothing personal: a place id, its category and when.
// Never uploaded; signed-in people use their account history instead.
import AsyncStorage from '@react-native-async-storage/async-storage';

const VIEWS = 'purday.recentViews.v1';
const OFF = 'purday.taste.off';
const MAX = 40;

export async function getDeviceViews() {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(VIEWS)) || '[]');
    return Array.isArray(list) ? list.filter((v) => v && v.id && v.category) : [];
  } catch { return []; }
}

export async function recordDeviceView(item) {
  if (!item?.id || item.kind === 'event' || !item.category) return;
  try {
    const rest = (await getDeviceViews()).filter((v) => v.id !== item.id);
    const next = [{ id: item.id, category: item.category, market: item.market ?? null, at: Date.now() }, ...rest].slice(0, MAX);
    await AsyncStorage.setItem(VIEWS, JSON.stringify(next));
  } catch { /* storage blocked: no device history, suggestions stay non-personal */ }
}

export async function clearDeviceViews() {
  try { await AsyncStorage.removeItem(VIEWS); } catch { /* nothing stored */ }
}

// "Personalised suggestions" switch, per device. Default on.
let off = null;
const subs = new Set();
export async function loadTasteOff() {
  if (off == null) {
    try { off = (await AsyncStorage.getItem(OFF)) === '1'; } catch { off = false; }
    subs.forEach((f) => f());
  }
  return off;
}
export function getTasteOff() { return !!off; }
export async function setTasteOff(v) {
  off = !!v;
  subs.forEach((f) => f());
  try { await AsyncStorage.setItem(OFF, off ? '1' : '0'); } catch { /* stays for this session */ }
}
export function subscribeTasteOff(f) { subs.add(f); return () => subs.delete(f); }
