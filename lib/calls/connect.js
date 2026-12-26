// Getting into the room, with a second and third try. Each try is closed before the next, so
// there is never a second me in the call.
//   Stuck after 4 s: no answer from the server -> start again. A server that answered but no
//   sound path yet -> up to twice that, then again through the provider's relay (gets past
//   strict networks). On a connection already seen to be slow, 8 s: starting over would only
//   throw away progress.
export const GIVE_UP = 20_000;
const wait = (n) => new Promise((ok) => { setTimeout(ok, n); });
export async function connectRoom({ lk, make, url, token, slow, until, alive, onRetry }) {
  const patience = slow ? 8000 : 4000; let relay = false;
  for (let n = 0; alive() && Date.now() < until; n += 1) {
    const r = make(); let signalled = 0; const from = Date.now(); const left = until - from; const last = n >= 2;
    r.once(lk.RoomEvent.SignalConnected, () => { signalled = Date.now(); });
    let done = null;
    const p = r.connect(url, token, { maxRetries: 0, websocketTimeout: left, peerConnectionTimeout: left, ...(relay ? { rtcConfig: { iceTransportPolicy: 'relay' } } : {}) }).then(() => { done = 'ok'; }, (e) => { done = e; });
    while (!done && alive() && Date.now() < until) {
      const stuck = signalled ? Date.now() - signalled > patience * 2 : Date.now() - from > patience;
      if (stuck && !last) break;
      await Promise.race([p, wait(100)]);
    }
    if (done === 'ok' && alive()) return r;
    r.removeAllListeners(); await Promise.race([r.disconnect(true).catch(() => {}), wait(500)]);
    if (last || !alive()) break;
    relay = signalled > 0 && !relay; onRetry?.();
    if (done) await wait(400 * (n + 1)); // refused at once: a moment's pause
  }
  throw new Error('connect');
}
