// "Saved on this device" + Sign in, shown briefly after a guest saves from a card list.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, radius, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

export function GuestSaveToast({ visible, onSignIn }) {
  const { t } = useLocale();
  const { isDesktop } = useLayout();
  if (!visible) return null;
  return (
    <View style={[styles.toast, isDesktop && styles.desk]} role="status" aria-live="polite">
      <AppText variant="label" color={colors.textHi} style={{ flex: 1 }}>{t('travel.deviceSaveNote')}</AppText>
      <Pressable accessibilityRole="button" onPress={onSignIn} hitSlop={8} style={styles.btn}>
        <AppText variant="bodySemi" color={colors.accent2}>{t('travel.signIn')}</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute', left: space.base, right: space.base, bottom: 104, zIndex: 20,
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    borderRadius: radius.lg, backgroundColor: colors.bgElevated2, borderWidth: 1, borderColor: colors.line,
  },
  desk: { left: undefined, right: space.xl, bottom: space.xl, maxWidth: 420 },
  btn: { minHeight: 44, justifyContent: 'center' },
});
