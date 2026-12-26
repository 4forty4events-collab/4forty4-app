// Pure helpers for calls.
export function duration(sec) {
  const s = Math.max(0, Math.floor(sec)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
}
// One line of the history, from what really happened to this person.
export function outcome(c) {
  const secs = c.connectedAt && c.endedAt ? (Date.parse(c.endedAt) - Date.parse(c.connectedAt)) / 1000 : 0;
  // Picked up isn't talked: without sound from someone else there was no call to time.
  if (c.answeredAt && !c.connectedAt && c.myState !== 'invited' && c.myState !== 'declined') return { key: 'notConnected', secs: 0 };
  if (c.answeredAt && c.myState !== 'invited' && c.myState !== 'declined') return { key: c.mine ? 'outgoing' : 'incoming', secs };
  if (c.mine) return { key: c.endReason === 'declined' ? 'wasDeclined' : c.endReason === 'cancelled' ? 'youCancelled' : 'noAnswer', secs: 0 };
  return { key: c.myState === 'declined' ? 'youDeclined' : 'missed', secs: 0 };
}
// Columns for n tiles in a w x h stage: the arrangement that gives the largest tiles.
export function grid(n, w, h) {
  let best = { cols: 1, size: 0 };
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols); const tw = w / cols; const th = h / rows;
    const size = Math.min(tw, th * (4 / 3)) * Math.min(th, tw);
    if (size > best.size) best = { cols, size };
  }
  return { cols: best.cols, rows: Math.ceil(n / best.cols) };
}
