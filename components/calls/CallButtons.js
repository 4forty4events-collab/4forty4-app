import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Icon } from '../ui/Icon';
import { AppText, colors, space } from '../../lib/theme';
import { useCalls } from '../../lib/calls/CallContext';
import { useLocale } from '../../providers/LocaleProvider';

// Audio and video, at the top of a conversation or outing. Draws nothing where calls aren't
// available, and "Join call" when one is already on.
export function CallButtons({ kind, target, title, tint = colors.textHi, style }) {
  const { available, call, live, start } = useCalls();
  const { t } = useLocale();
  if (!available || !target || !available.kinds.includes(kind)) return null;
  const here = (c) => c && c.kind === kind && target === (c.kind === 'direct' ? c.otherId : c.kind === 'group' ? c.groupId : c.tripId);
  if (here(call)) return null;
  if (live?.some(here)) {
    return (
      <Pressable onPress={() => start(kind, target, { title })} accessibilityRole="button" style={[styles.join, style]}>
        <Icon name="phone" size={16} color={colors.onLive} /><AppText variant="label" color={colors.onLive}>{t('call.join')}</AppText>
      </Pressable>
    );
  }
  const b = (icon, label, video) => (
    <Pressable onPress={() => start(kind, target, { video, title })} disabled={!!call} accessibilityRole="button" accessibilityLabel={label} style={[styles.btn, call && styles.off]}>
      <Icon name={icon} size={21} color={tint} />
    </Pressable>
  );
  return <View style={[styles.row, style]}>{b('phone', t('call.audio'), false)}{available.video ? b('video', t('call.video'), true) : null}</View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  join: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: space.md, borderRadius: 18, backgroundColor: colors.live },
});
