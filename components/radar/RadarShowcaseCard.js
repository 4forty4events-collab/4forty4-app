import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { RadarPulse } from './RadarPulse';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';

// The Radar card on the You tab — a portrait card set apart from the lists around it.
// Taps open the Radar screen, where alerts are switched on.
export function RadarShowcaseCard({ onPress }) {
  const { t } = useLocale();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('pp.openRadar')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.topRow}>
        <RadarPulse size={58} />
      </View>

      <AppText variant="title" style={styles.title}>{t('drop.radar')}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.subtitle}>
        {t('pp.radarSub')}
      </AppText>

      <View style={styles.footer}>
        <AppText variant="label" color={colors.accent}>{t('pp.openRadar')}</AppText>
        
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    padding: space.lg,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: tint(colors.accent, 0.35),
    // Ambient warm glow — the pulse reads as lighting its own card (iOS colored shadow;
    // Android falls back to a soft neutral elevation).
    shadowColor: colors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  pressed: { opacity: 0.9 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  flagship: { backgroundColor: colors.star, borderRadius: radius.pill, paddingVertical: 4, paddingHorizontal: 11 },
  title: { fontSize: 22, marginBottom: 4 },
  subtitle: { lineHeight: 21, marginBottom: space.base },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
