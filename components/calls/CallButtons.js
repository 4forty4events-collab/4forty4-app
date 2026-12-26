import React, { useEffect } from 'react';
import { View, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { Icon } from '../ui/Icon';
import { AppText, colors, space } from '../../lib/theme';
import { useCalls } from '../../lib/calls/CallContext';
import { useLocale } from '../../providers/LocaleProvider';

// Audio and video, at the top of a conversation or outing. Draws nothing where calls aren't
// available, and "Join call" when one is already on.
export function CallButtons({ kind, target, title, tint = colors.textHi, style, ready = true, onNotReady }) {
  const { available, call, live, start, prepare } = useCalls();
  const { t } = useLocale(); const { width } = useWindowDimensions();
  const shown = !!available && !!target && available.kinds.includes(kind);
  useEffect(() => { if (shown && ready) prepare?.(); }, [shown, ready, prepare]); // so a call starts sooner
  if (!available || !target || !available.kinds.includes(kind)) return null;
  const here = (c) => c && c.kind === kind && target === (c.kind === 'direct' ? c.otherId : c.kind === 'group' ? c.groupId : c.tripId);
  if (here(call)) return null;
  const on = live?.find(here);
  if (on) {
    // Says what you'd be joining. A video call can be joined with sound only.
    const video = on.video && available.video; const label = t(video ? 'call.joinVideo' : 'call.joinAudio');
    return (
      <View style={[styles.row, styles.gap, style, styles.clear]}>
        {video ? <Pressable onPress={() => start(kind, target, { title })} accessibilityRole="button" accessibilityLabel={t('call.joinSound')} style={[styles.join, styles.round]}><Icon name="phone" size={17} color={colors.onLive} /></Pressable> : null}
        <Pressable onPress={() => start(kind, target, { title, video })} accessibilityRole="button" accessibilityLabel={label} style={styles.join}>
          <Icon name={video ? 'video' : 'phone'} size={17} color={colors.onLive} /><AppText variant="label" color={colors.onLive}>{width < 520 ? t('call.joinShort') : label}</AppText>
        </Pressable>
      </View>
    );
  }
  const b = (icon, label, video) => (
    <Pressable onPress={() => (ready ? start(kind, target, { video, title }) : onNotReady?.())} disabled={!!call} accessibilityRole="button" accessibilityLabel={label} style={[styles.btn, (call || !ready) && styles.off]}>
      <Icon name={icon} size={21} color={tint} />
    </Pressable>
  );
  return <View style={[styles.row, style]}>{b('phone', t('call.audio'), false)}{available.video ? b('video', t('call.video'), true) : null}</View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.4 }, gap: { gap: 6 }, clear: { backgroundColor: 'transparent' }, round: { width: 40, paddingHorizontal: 0, justifyContent: 'center' },
  join: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: space.md, borderRadius: 20, backgroundColor: colors.live },
});
