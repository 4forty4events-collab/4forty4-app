import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { AppText, colors, radius } from '../../lib/theme';

// A filter. Selected is the lime highlighter, on every surface. `floating` sits on a photo
// or the map. (`tint` is accepted for older callers; categories no longer recolour the control.)
export function Chip({ label, selected, onPress, floating, style }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole={onPress ? 'button' : undefined}
      aria-pressed={onPress ? !!selected : undefined}
      style={({ pressed, hovered }) => [
        styles.chip,
        floating && styles.floating,
        onPress && hovered && !selected && styles.hover,
        selected && styles.on,
        pressed && onPress && { opacity: 0.75 },
        style,
      ]}
    >
      <AppText variant="label" color={selected ? colors.onMark : colors.textHi}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, minHeight: 38, justifyContent: 'center', paddingHorizontal: 13, backgroundColor: 'transparent' },
  floating: { backgroundColor: colors.bgBase, borderColor: colors.lineStrong },
  hover: { borderColor: colors.lineStrong },
  on: { backgroundColor: colors.mark, borderColor: colors.mark },
});
