// Alerts while Purday is closed, on the website. Off until EXPO_PUBLIC_WEB_PUSH_KEY is in the build: then nothing shows and
// nothing is asked. The browser's question only ever follows a press on the switch.
import { supabase } from '../supabase';
import { getIntlLanguage } from '../i18n/intl';

const KEY = process.env.EXPO_PUBLIC_WEB_PUSH_KEY ?? '';
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
const sameKey = (sub) => !sub.options?.applicationServerKey || b64(sub.options.applicationServerKey) === KEY;

// 'none' nothing to show | 'install' iPhone: needs Purday on the home screen first | 'unsupported' | 'blocked' in the browser | 'off' | 'on'
export async function alertState() {
  if (!KEY) return 'none';
  if (!can()) return apple() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try { return Notification.permission === 'granted' && (await current()) ? 'on' : 'off'; } catch { return 'off'; }
}
async function tellServer(sub) {
  const j = sub.toJSON(); const { error } = await supabase.rpc('register_web_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lang: getIntlLanguage() });
  if (error) throw error;
}
export async function turnOnAlerts() {
  if (!KEY || !can()) return alertState();
  if ((await Notification.requestPermission()) !== 'granted') return alertState();
  const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; }
  // Asking the carrier can hang on a bad line: after 40 s say it did not work, and undo it should it still arrive.
  if (!sub) {
    const ask = reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) }); let waiting;
    sub = await Promise.race([ask, new Promise((_, no) => { waiting = setTimeout(() => { ask.then((s) => s.unsubscribe()).catch(() => {}); no(new Error('late')); }, 40000); })]).finally(() => clearTimeout(waiting));
  }
  // Never say "on" when the server does not know this browser.
  try { await tellServer(sub); } catch (e) { await sub.unsubscribe().catch(() => {}); throw e; }
  return 'on';
}
export async function turnOffAlerts() {
  if (!KEY || !can()) return alertState();
  const sub = await current();
  // The browser's own switch counts even if the server cannot be reached: an address given up is refused, then forgotten.
  if (sub) { try { await supabase.rpc('unregister_web_push', { p_endpoint: sub.endpoint }); } catch { /* see above */ } await sub.unsubscribe(); }
  return alertState();
}
// At each start: browsers renew addresses, and the language may have changed. Only where alerts were already on.
export async function refreshAlerts() {
  try { if (KEY && can() && Notification.permission === 'granted') { const sub = await current(); if (sub) await (sameKey(sub) ? tellServer(sub) : turnOnAlerts()); } } catch { /* next time */ }
}
// A pressed alert: from the worker while Purday is open somewhere, or left in its cache when it had to open Purday.
export function onAlertPressed(fn) {
  if (!can()) return () => {}; const h = (e) => { if (e.data?.purday === 'alert') fn(e.data.data); };
  navigator.serviceWorker.addEventListener('message', h); return () => navigator.serviceWorker.removeEventListener('message', h);
}
export async function alertThatOpenedTheApp() {
  try { if (!can() || !(await caches.has('purday-alert'))) return null; const c = await caches.open('purday-alert'); const r = await c.match('/__alert'); await caches.delete('purday-alert'); const v = r && (await r.json()); return v && Date.now() - v.at < 60000 ? v.data : null; } catch { return null; }
}
