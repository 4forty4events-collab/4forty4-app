// One player for the whole app: starting a note stops the one before it, and leaving the
// conversation doesn't cut the sound. Where you stopped in a note is remembered.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { playUrl } from './voiceRepository';
import { nextSpeed } from './format';

let audio = null; const subs = new Set(); const places = new Map(); // note id -> ms
let state = { id: null, playing: false, loading: false, ms: 0, error: null, speed: 1 };
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const canPlay = () => Platform.OS === 'web' && typeof window !== 'undefined' && !!window.Audio;

function element() {
  if (audio) return audio;
  audio = new window.Audio(); audio.preload = 'auto';
  audio.ontimeupdate = () => { if (state.id && !state.loading) { const ms = audio.currentTime * 1000; places.set(state.id, ms); set({ ms }); } };
  audio.onplaying = () => set({ playing: true, loading: false, error: null });
  audio.onpause = () => set({ playing: false });
  audio.onended = () => { places.delete(state.id); set({ playing: false, ms: 0 }); };
  audio.onwaiting = () => set({ loading: true });
  audio.oncanplay = () => set({ loading: false });
  return audio;
}

// `src` plays a local recording (preview) without asking the server for a link.
export async function toggle(id, { src } = {}) {
  const a = element();
  if (state.id === id && state.playing) { a.pause(); return; }
  if (state.id === id && a.src && !state.error && (a.dataset.until ?? 0) > Date.now()) { a.play().catch(fail(id)); return; }
  a.pause(); set({ id, playing: false, loading: true, error: null, ms: places.get(id) ?? 0 });
  try {
    const url = src ?? await playUrl(id);
    if (state.id !== id) return; // something else was pressed meanwhile
    a.src = url; a.dataset.until = src ? Number.MAX_SAFE_INTEGER : Date.now() + 270_000; // links last 5 min
    a.playbackRate = state.speed; a.preservesPitch = true;
    const at = places.get(id);
    if (at) a.addEventListener('loadedmetadata', () => { a.currentTime = at / 1000; }, { once: true });
    await a.play();
  } catch (e) { fail(id)(e); }
}
const fail = (id) => (e) => { if (state.id === id && e?.name !== 'AbortError') set({ playing: false, loading: false, error: e?.gone ? 'gone' : 'failed' }); };

export function seek(id, ms) {
  places.set(id, ms);
  if (state.id === id && audio?.src) audio.currentTime = ms / 1000;
  set(state.id === id ? { ms } : {});
}
export function cycleSpeed() { const speed = nextSpeed(state.speed); if (audio) audio.playbackRate = speed; set({ speed }); }
export function stop(id) { if (audio && (!id || state.id === id)) { audio.pause(); set({ playing: false, loading: false }); } }
const snapshot = () => state;
export const placeOf = (id) => places.get(id) ?? 0;
export const useVoicePlayer = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, snapshot, snapshot);
