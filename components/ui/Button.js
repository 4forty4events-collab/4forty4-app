import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, colors, radius, space, tint } from '../../lib/theme';
import { Spinner } from './Spinner';
import { Icon } from './Icon';

// The app's button. `variant`: primary (one per screen), secondary
// (outlined, quiet), ghost (text-only), danger. Press state dims/deepens; disabled
// mutes. `icon` is a name from Icon.js. Full-width by default; pass style to constrain.
export function Button({
  label, onPress, variant = 'primary', disabled, loading, icon, style, textColor, full = true,
}) {
  const v = VARIANTS[variant] ?? VARIANTS.primary;
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.base,
        full && styles.full,
        { backgroundColor: v.bg, borderColor: v.border },
        pressed && !isDisabled && { backgroundColor: v.bgPress ?? v.bg, opacity: v.bgPress ? 1 : 0.85 },
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <Spinner color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={18} color={textColor ?? v.fg} /> : null}
          <AppText variant="label" color={textColor ?? v.fg} style={styles.label}>{label}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const VARIANTS = {
  primary: { bg: colors.accent, bgPress: colors.accentPress, border: 'transparent', fg: colors.onAccent },
  secondary: { bg: 'transparent', border: colors.lineStrong, fg: colors.textHi },
  onForest: { bg: colors.mark, border: colors.mark, fg: colors.onMark }, // on a forest ground or a photo
  ghost: { bg: 'transparent', border: 'transparent', fg: colors.accent2 },
  danger: { bg: 'transparent', border: tint(colors.danger, 0.4), fg: colors.danger },
};

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, borderWidth: 1, minHeight: 50, paddingVertical: 12, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  full: { alignSelf: 'stretch' },
  disabled: { opacity: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { fontSize: 15 },
});
