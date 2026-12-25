import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { canRecord, startRecording } from '../../lib/voice/recorder';
import { MIN_MS, clock, dragIntent } from '../../lib/voice/format';
import { sendVoice } from '../../lib/voice/voiceRepository';
import { stop as stopPlayer } from '../../lib/voice/player';
import { VoiceBubble } from './VoiceBubble';

// The microphone in a conversation. Two ways to record, one button:
//   hold     talk, let go to send; slide towards the start to cancel, slide up to keep going
//   tap      hands-free: then listen back, send or delete
// A failed send keeps the recording here with "Try again"; nothing is lost or sent twice.
//
// phase: idle | starting | holding | locked | preview | sending | failed
const HOLD_MS = 300;
const LIVE = 28;

export function VoiceComposer({ target, senderId, onSent, onActive }) {
  const { t, isRTL } = useLocale();
  const [phase, setPhaseState] = useState('idle');
  const [ms, setMs] = useState(0);
  const [levels, setLevels] = useState([]);
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const rec = useRef(null); const ph = useRef('idle'); const press = useRef(null); const alive = useRef(true); const url = useRef(null);
  const setPhase = useCallback((p) => { ph.current = p; if (alive.current) { setPhaseState(p); onActive?.(p !== 'idle'); } }, [onActive]);

  const reset = useCallback(() => {
    rec.current?.cancel(); rec.current = null; press.current = null;
    if (url.current) { stopPlayer('preview'); URL.revokeObjectURL(url.current); url.current = null; }
    if (alive.current) { setNote(null); setMs(0); setLevels([]); setDrag({ dx: 0, dy: 0 }); }
    setPhase('idle');
  }, [setPhase]);
  // Leaving the screen turns the microphone off.
  useEffect(() => { alive.current = true; return () => { alive.current = false; rec.current?.cancel(); if (url.current) { stopPlayer('preview'); URL.revokeObjectURL(url.current); } }; }, []);

  const send = useCallback(async (n) => {
    setNote(n); setError(null); stopPlayer('preview'); setPhase('sending');
    try { await sendVoice(n, { senderId, ...target }); reset(); onSent?.(); } catch (e) { if (alive.current) setError(errorText(e, t)); setPhase('failed'); }
  }, [senderId, target, reset, onSent, setPhase, t]);

  const finish = useCallback(async (then) => {
    const r = rec.current; rec.current = null; if (!r) return;
    const out = await r.stop(); if (!out) return;
    if (out.durationMs < MIN_MS || !out.blob.size) { setError(t('voice.tooShort')); reset(); return; }
    const n = { ...out, id: crypto.randomUUID() };
    if (then === 'send') { send(n); return; }
    url.current = URL.createObjectURL(n.blob); setNote(n); setPhase('preview');
  }, [reset, send, setPhase, t]);

  const begin = useCallback(async () => {
    setError(null); stopPlayer(); setPhase('starting');
    try {
      const r = await startRecording({
        onTick: ({ ms: m, level }) => { if (!alive.current) return; setMs(m); setLevels((l) => [...l.slice(-(LIVE - 1)), level]); },
        onLimit: () => finish('preview'),
      });
      if (!alive.current || ph.current !== 'starting') { r.cancel(); return; }
      rec.current = r;
      // Let go (or tapped) while the browser was still asking for permission: carry on
      // hands-free rather than sending a recording nobody could have made.
      setPhase(press.current ? 'holding' : 'locked');
    } catch (e) { setError(errorText(e, t)); reset(); }
  }, [finish, reset, setPhase, t]);

  const down = (e) => {
    if (ph.current !== 'idle' || e.nativeEvent.button > 0) return;
    e.preventDefault?.();
    const p = { x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, at: Date.now() }; press.current = p;
    const move = (ev) => {
      if (press.current !== p) return;
      const dx = Math.max(0, (p.x - ev.clientX) * (isRTL ? -1 : 1)); const dy = Math.max(0, p.y - ev.clientY);
      setDrag({ dx, dy });
      const want = dragIntent(dx, dy);
      if (want === 'cancel') { off(); reset(); } else if (want === 'lock' && ph.current === 'holding') { off(); press.current = null; setPhase('locked'); }
    };
    const up = (ev) => {
      off(); if (press.current !== p) return; press.current = null; setDrag({ dx: 0, dy: 0 });
      if (ev.type === 'pointercancel') { if (ph.current === 'holding') setPhase('locked'); return; }
      if (ph.current !== 'holding') return;
      if (Date.now() - p.at < HOLD_MS) setPhase('locked'); else finish('send');
    };
    const off = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    begin();
  };
  const key = (e) => { if ((e.nativeEvent.key === 'Enter' || e.nativeEvent.key === ' ') && ph.current === 'idle') { e.preventDefault?.(); begin(); } };

  if (!canRecord()) return null;
  const mic = (
    <View onPointerDown={down} style={styles.touch}>
      <Pressable onKeyDown={key} accessibilityRole="button" accessibilityLabel={t('voice.record')} style={[styles.mic, phase === 'holding' && styles.micOn]}>
        <Icon name="mic" size={20} color={phase === 'holding' ? colors.onLive : colors.accent} />
      </Pressable>
    </View>
  );
  const message = error ? <AppText variant="caption" color={colors.danger} style={styles.error} accessibilityLiveRegion="polite">{error}</AppText> : null;
  if (phase === 'idle') return <View>{message ? <View style={styles.bubbleError}>{message}</View> : null}{mic}</View>;

  const live = (
    <View style={styles.live} accessible accessibilityLabel={t('voice.recording')}>
      <View style={styles.dot} />
      <AppText variant="num" style={styles.time}>{clock(ms)}</AppText>
      <View style={styles.levels}>{levels.map((l, i) => <View key={i} style={[styles.level, { height: 3 + l * 25 }]} />)}</View>
    </View>
  );
  const btn = (icon, label, onPress, tone) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.round, tone === 'send' && styles.send]}>
      <Icon name={icon} size={20} color={tone === 'send' ? colors.onAccent : tone === 'danger' ? colors.danger : colors.textHi} />
    </Pressable>
  );
  return (
    <View style={styles.bar}>
      {message}
      <View style={styles.row}>
        {phase === 'holding' || phase === 'starting' ? (
          <>
            {live}
            <AppText variant="caption" color={colors.textLo} numberOfLines={3} style={[styles.hint, { opacity: Math.max(0.25, 1 - drag.dx / 110) }]}>{t(phase === 'starting' ? 'voice.starting' : 'voice.holdHint')}</AppText>
            {mic}
          </>
        ) : phase === 'locked' ? (
          <>
            {btn('trash', t('voice.discard'), reset, 'danger')}
            {live}
            {btn('stop', t('voice.listen'), () => finish('preview'))}
            {btn('send', t('voice.send'), () => finish('send'), 'send')}
          </>
        ) : (
          <>
            {phase === 'sending' ? null : btn('trash', t('voice.discard'), reset, 'danger')}
            <View style={styles.preview}>{note ? <VoiceBubble note={{ ...note, id: 'preview' }} src={url.current ?? (url.current = URL.createObjectURL(note.blob))} /> : null}</View>
            {phase === 'sending'
              ? <View style={styles.round} accessibilityLabel={t('voice.sending')} accessible><Spinner size="small" color={colors.accent} /></View>
              : phase === 'failed'
                ? <Pressable onPress={() => send(note)} accessibilityRole="button" style={styles.retry}><AppText variant="label" color={colors.accent2}>{t('voice.retry')}</AppText></Pressable>
                : btn('send', t('voice.send'), () => send(note), 'send')}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { touchAction: 'none', userSelect: 'none', cursor: 'pointer' },
  mic: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  micOn: { backgroundColor: colors.live, borderColor: colors.live, transform: [{ scale: 1.15 }] },
  bar: { flex: 1, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 },
  live: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.live },
  time: { minWidth: 40 },
  levels: { flex: 1, minWidth: 0, height: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' },
  level: { width: 3, borderRadius: 1, backgroundColor: colors.accent },
  hint: { maxWidth: 150 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  send: { backgroundColor: colors.accent },
  preview: { flex: 1, minWidth: 0, maxWidth: 380 },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  error: { maxWidth: 260 },
  bubbleError: { position: 'absolute', bottom: 52, end: 0, width: 240, padding: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: 6, zIndex: 2 },
});
