// Shown whenever a screen is displaying the offline pack instead of live data.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, radius, space } from '../../lib/theme';

function ago(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function OfflineBanner({ savedAt, style }) {
  if (!savedAt) return null;
  return (
    <View style={[styles.wrap, style]} role="status" aria-live="polite">
      <AppText variant="bodySemi" color={colors.textHi}>{`Offline copy · saved ${ago(savedAt)}`}</AppText>
      <AppText variant="label" color={colors.textLo}>You're seeing what was saved on this device. Changes need a connection.</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 2, marginHorizontal: space.base, marginVertical: space.sm },
});
