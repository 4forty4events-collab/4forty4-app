// Browser recording: MediaRecorder at a voice bitrate, plus an analyser for the live level.
import { MAX_MS, toBars } from './format';

// AAC in MP4 first: every current browser plays it, including older Safari, which can't play
// WebM. Browsers that can't record it fall through to Opus.
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const pick = () => TYPES.find((t) => window.MediaRecorder?.isTypeSupported?.(t));

export const canRecord = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!pick();

function voiceError(e) {
  const name = e?.name;
  const key = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'noMic' : name === 'NotReadableError' ? 'busy' : 'failed';
  return Object.assign(new Error(name ?? 'mic'), { i18nKey: `voice.${key}` });
}

// Starts at once and resolves when the microphone is really on. onTick({ms, level}) ~12x/s.
export async function startRecording({ onTick, onLimit } = {}) {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); } catch (e) { throw voiceError(e); }
  const type = pick();
  let rec;
  try { rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 }); } catch (e) { stream.getTracks().forEach((t) => t.stop()); throw voiceError(e); }
  const chunks = []; const samples = [];
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  const ctx = new Ctx(); const an = ctx.createAnalyser(); an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an); ctx.resume?.().catch(() => {});
  const buf = new Float32Array(an.fftSize);
  rec.start(500);
  const t0 = performance.now();
  const elapsed = () => Math.round(performance.now() - t0);
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0; for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
    const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
    samples.push(level); onTick?.({ ms: elapsed(), level });
    if (elapsed() >= MAX_MS) onLimit?.();
  }, 80);
  let done = false;
  const close = () => { done = true; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); };
  // The microphone being pulled out ends the recording; what was said is kept.
  stream.getAudioTracks()[0].onended = () => { if (!done) onLimit?.(); };
  return {
    stop: () => new Promise((res) => {
      if (done) { res(null); return; }
      const ms = elapsed();
      rec.onstop = () => { close(); const mime = type.split(';')[0]; res({ blob: new Blob(chunks, { type: mime }), mime, durationMs: ms, waveform: toBars(samples) }); };
      rec.stop();
    }),
    cancel: () => { if (done) return; rec.onstop = null; try { rec.stop(); } catch { /* already stopped */ } close(); },
  };
}
