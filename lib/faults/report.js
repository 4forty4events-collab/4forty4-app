// Sends what describe.js allows, at most five different faults a visit. No name, account, address or time of day goes with it.
// Until the database has `report_fault` (or offline), nothing happens: a report must never cause a second fault.
import { Platform } from 'react-native';
import { supabase } from '../supabase';
import { describe } from './describe';

const said = new Set(); let where = null;
export const onScreen = (name) => { where = name; };
const release = () => { try { return /\/index-([0-9a-f]{8})/.exec([...document.scripts].map((s) => s.src).join(' '))?.[1]; } catch { return null; } };

export function reportFault(error, kind, screen = where) {
  try {
    if (typeof __DEV__ !== 'undefined' && __DEV__) return;
    const p = describe(error, { kind, screen, release: release(), ua: Platform.OS === 'web' ? navigator.userAgent : Platform.OS });
    const key = `${p.kind}|${p.name}|${p.detail}|${p.place}`; if (said.has(key) || said.size >= 5) return; said.add(key);
    supabase.rpc('report_fault', { p }).then(() => {}, () => {});
  } catch { /* never */ }
}

// Faults outside drawing: a tap or an answer that failed. The page still stands, so nothing is shown.
let listening = false;
export function listenForFaults() {
  if (listening || Platform.OS !== 'web' || typeof window === 'undefined') return; listening = true;
  window.addEventListener('error', (e) => { if (e.error) reportFault(e.error, 'quiet'); });
  // Refused or dropped requests are ordinary life on a phone, and the screens say so themselves.
  window.addEventListener('unhandledrejection', (e) => { const r = e.reason; if (r instanceof Error && !/fetch|network|load failed|abort/i.test(`${r.name} ${r.message}`)) reportFault(r, 'quiet'); });
}
