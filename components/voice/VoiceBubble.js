import React, { useRef, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, tint } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { useLocale } from '../../providers/LocaleProvider';
import { clock, BARS } from '../../lib/voice/format';
import { canPlay, cycleSpeed, placeOf, seek, toggle, useVoicePlayer } from '../../lib/voice/player';

// One voice note. The wave is the recording's own loudness; press anywhere on it to jump.
// On a sent (dark) bubble the colours invert, so sent and received read apart at a glance.
export function VoiceBubble({ note, src, mine }) {
  const { t, isRTL } = useLocale();
  const p = useVoicePlayer();
  const [w, setW] = useState(0);
  const track = useRef(null);
  if (!note) return <View style={styles.wrap}><Spinner size="small" color={mine ? colors.onAccent : colors.accent} /></View>;
  const active = p.id === note.id;
  const ms = active ? p.ms : placeOf(note.id);
  const total = note.durationMs;
  const fg = mine ? colors.onAccent : colors.accent;
  const text = mine ? colors.onAccent : colors.textLo;
  const bars = note.waveform?.length ? note.waveform : Array(BARS).fill(0);
  const playing = active && p.playing;
  const jump = (to) => seek(note.id, Math.min(total - 50, Math.max(0, to)));
  const press = (e) => {
    const x = e.nativeEvent.locationX ?? e.nativeEvent.offsetX;
    if (!w || !Number.isFinite(x)) return;
    jump(((isRTL ? w - x : x) / w) * total);
  };
  if (!canPlay()) return <View style={styles.wrap}><Icon name="mic" size={18} color={fg} /><AppText variant="meta" color={text}>{t('voice.webOnly', { time: clock(total) })}</AppText></View>;
  return (
    <View>
      <View style={styles.wrap}>
        <Pressable onPress={() => toggle(note.id, { src })} style={[styles.play, { backgroundColor: fg }]} hitSlop={6} accessibilityRole="button"
          accessibilityLabel={t(playing ? 'voice.pause' : 'voice.play', { time: clock(total) })}>
          {active && p.loading && !p.error ? <Spinner size="small" color={mine ? colors.accent : colors.onAccent} /> : <Icon name={playing ? 'pause' : 'play'} size={18} color={mine ? colors.accent : colors.onAccent} fill />}
        </Pressable>
        <Pressable ref={track} onLayout={(e) => setW(e.nativeEvent.layout.width)} onPress={press} style={styles.wave} accessibilityRole="adjustable" accessibilityLabel={t('voice.position')}
          aria-valuemin={0} aria-valuemax={Math.round(total / 1000)} aria-valuenow={Math.round(ms / 1000)} aria-valuetext={`${clock(ms)} / ${clock(total)}`}
          onKeyDown={(e) => { const k = e.nativeEvent.key; if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault?.(); jump(ms + ((k === 'ArrowRight') !== isRTL ? 5000 : -5000)); } }}>
          {bars.map((b, i) => (
            <View key={i} pointerEvents="none" style={[styles.bar, { height: 3 + (b / 100) * 23, backgroundColor: ms > 0 && i / bars.length <= ms / total ? fg : tint(fg, 0.35) }]} />
          ))}
        </Pressable>
      </View>
      <View style={styles.foot}>
        <AppText variant="caption" color={text}>{ms > 0 ? `${clock(ms)} / ${clock(total)}` : clock(total)}</AppText>
        {active ? (
          <Pressable onPress={cycleSpeed} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('voice.speed', { n: p.speed })}>
            <AppText variant="label" color={mine ? colors.onAccent : colors.accent2}>{`${p.speed}×`}</AppText>
          </Pressable>
        ) : null}
      </View>
      {active && p.error ? <AppText variant="caption" color={mine ? colors.onAccent : colors.danger} accessibilityLiveRegion="polite">{t(p.error === 'gone' ? 'voice.gone' : 'voice.playFailed')}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, minWidth: 210 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  wave: { flex: 1, minWidth: 140, height: 44, flexDirection: 'row', alignItems: 'center', gap: 2 },
  bar: { flex: 1, borderRadius: 1 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 20, paddingStart: 52 },
});
