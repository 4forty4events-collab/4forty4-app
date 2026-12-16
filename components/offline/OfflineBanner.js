// Shown whenever a screen is displaying the offline pack instead of live data.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, radius, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

export function agoText(iso, t, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return t('off.ago_now');
  if (mins < 60) return t('off.ago_min', { n: mins });
  const h = Math.round(mins / 60);
  if (h < 48) return t('off.ago_h', { n: h });
  return t('off.ago_d', { n: Math.round(h / 24) });
}

export function OfflineBanner({ savedAt, style }) {
  const { t } = useLocale();
  if (!savedAt) return null;
  return (
    <View style={[styles.wrap, style]} role="status" aria-live="polite">
      <AppText variant="bodySemi" color={colors.textHi}>{t('off.copyTitle', { ago: agoText(savedAt, t) })}</AppText>
      <AppText variant="label" color={colors.textLo}>{t('off.copyBody')}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 2, marginHorizontal: space.base, marginVertical: space.sm },
});
