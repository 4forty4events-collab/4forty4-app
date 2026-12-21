import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { RadarPulse } from './RadarPulse';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// The Radar entry on Discover — a full-width editorial card between shelf sections.
// Taps open the Radar screen (a live scan of what's around you).
export function RadarTeaserCard({ onPress, style }) {
  const { t: tr } = useLocale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={tr('ui.radarA11y')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      <View style={styles.row}>
        <RadarPulse size={56} color={colors.mark} />

        <View style={styles.body}>
          <AppText variant="title" color={colors.onPhoto}>{tr('ui.radarTitle')}</AppText>
          <AppText variant="label" color={colors.onPhotoLo}>
            {tr('ui.radarBody')}
          </AppText>
        </View>

        <View style={styles.go}>
          <AppText variant="label" color={colors.onMark}>{tr('ui.scan')}</AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.base, marginBottom: space.xxl, paddingVertical: space.xl, paddingHorizontal: space.lg, borderRadius: radius.sm, backgroundColor: colors.forest },
  pressed: { opacity: 0.9 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.base },
  body: { flex: 1, gap: 2 },
  go: { backgroundColor: colors.mark, borderRadius: radius.sm, minHeight: 40, justifyContent: 'center', paddingHorizontal: space.base },
});
