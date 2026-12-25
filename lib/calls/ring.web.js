// Ringing, made with Web Audio (nothing to download). Browsers stay silent on a page nobody
// has touched yet; the incoming card shows either way. If the tab is in the background and
// the person already allowed notifications, one is shown too.
let ctx = null;
export function ring(kind, { title } = {}) {
  let note = null; let on = true; const base = document.title;
  const beep = () => {
    if (!on) return;
    try {
      ctx ??= new (window.AudioContext ?? window.webkitAudioContext)(); ctx.resume?.().catch(() => {});
      if (ctx.state !== 'running') return;
      const tones = kind === 'in' ? [[660, 0, 0.18], [880, 0.22, 0.3]] : [[440, 0, 0.9]];
      for (const [f, at, len] of tones) {
        const o = ctx.createOscillator(); const g = ctx.createGain(); const t = ctx.currentTime + at;
        o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(kind === 'in' ? 0.12 : 0.04, t + 0.03); g.gain.linearRampToValueAtTime(0, t + len);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.05);
      }
    } catch { /* no sound here; the card is still shown */ }
  };
  beep(); const iv = setInterval(beep, kind === 'in' ? 1800 : 3500);
  if (title) {
    document.title = title;
    try { if (document.hidden && window.Notification?.permission === 'granted') { note = new Notification(title, { tag: 'purday-call' }); note.onclick = () => { window.focus(); note.close(); }; } } catch { /* not supported */ }
  }
  return () => { on = false; clearInterval(iv); note?.close(); if (title && document.title === title) document.title = base; };
}
