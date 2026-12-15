import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { RadarPulse } from './RadarPulse';
import { AppText, colors, space, radius } from '../../lib/theme';

// The Radar entry on Discover — a full-width editorial card between shelf sections.
// Taps open the Radar screen (a live scan of what's around you).
export function RadarTeaserCard({ onPress, style }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open Radar: what’s around you right now"
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      <AppText variant="caption" color={colors.textMute} style={styles.eyebrow}>RADAR · LIVE SCAN</AppText>

      <View style={styles.row}>
        <RadarPulse size={50} />

        <View style={styles.body}>
          <AppText variant="bodySemi" style={styles.title}>Purday Radar</AppText>
          <AppText variant="label" color={colors.textLo} numberOfLines={2} style={styles.subtitle}>
            See what’s open, on and worth it around you — with where every result comes from.
          </AppText>
        </View>

        <View style={styles.toggleWrap}>
          <AppText variant="label" color={colors.accent}>Scan ›</AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.base,
    marginTop: space.xs,
    marginBottom: space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(232,137,74,0.4)',
    backgroundColor: colors.bgElevated,
    // Ambient warm glow so it reads as a premium asset, not a flat button.
    shadowColor: colors.accent,
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5,
  },
  pressed: { opacity: 0.9 },
  eyebrow: { letterSpacing: 1.2, marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  body: { flex: 1 },
  title: { marginBottom: 3 },
  subtitle: { lineHeight: 16 },
  toggleWrap: { opacity: 0.9 },
});
