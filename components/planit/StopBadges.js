import React, { memo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, radius, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// Stop badges. Every one reflects a real field (see stopBadges in lib/planit/scenario):
// state, role, a recorded booking, a backup count, or user-entered data. At most three.
// A badge with an `action` is a button that opens what it names — PLAN B opens the
// backups, a role badge opens the role picker. Nothing here is decorative.

const TONE = {
  success: { bg: tint(colors.success, 0.14), fg: colors.success },
  accent: { bg: tint(colors.accent, 0.16), fg: colors.accent },
  accent2: { bg: tint(colors.accent2, 0.16), fg: colors.accent2 },
  info: { bg: tint(colors.accent2, 0.1), fg: colors.accent2 },
  mute: { bg: tint(colors.textLo, 0.1), fg: colors.textLo },
};

export const StopBadges = memo(function StopBadges({ badges, onAction }) {
  const { t: tr } = useLocale();
  if (!badges?.length) return null;
  return (
    <View style={styles.row}>
      {badges.map((b) => {
        const t = TONE[b.tone] ?? TONE.mute;
        const label = tr(`stop.b_${b.key}`, { n: b.n }); // English `b.label` stays in the model for tests
        const body = <AppText variant="caption" color={t.fg}>{label}</AppText>;
        return b.action && onAction ? (
          <Pressable key={b.key} onPress={() => onAction(b.action)} hitSlop={6}
            style={[styles.badge, { backgroundColor: t.bg }]}
            accessibilityRole="button" accessibilityLabel={tr('stop.badgeOpen', { b: label })}>
            {body}
          </Pressable>
        ) : (
          <View key={b.key} style={[styles.badge, { backgroundColor: t.bg }]}>{body}</View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
  badge: { borderRadius: radius.sm, paddingVertical: 2, paddingHorizontal: 6 },
});
