// How long each step of connecting took. Holds no person, call, conversation or address: only
// durations and what kind of call and device it was. Kept 90 days (call_timings).
const STEPS = ['library', 'mic', 'token', 'livekit', 'audio'];
const ms = (v) => (Number.isFinite(v) ? Math.round(v) : null);
export function timing(m, outcome, stage, ua = '') {
  const out = { role: m.role, outcome, stage, group: m.kind !== 'direct', video: !!m.video, device: /iPhone|iPad/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : 'computer', retries: m.retries ?? 0 };
  for (const k of STEPS) out[k] = ms(m[k]);
  // The steps added up: the time the other person took to pick up is not ours to measure.
  out.total = STEPS.every((k) => out[k] !== null) ? STEPS.reduce((n, k) => n + out[k], 0) : null;
  return out;
}
