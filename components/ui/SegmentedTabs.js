import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';

// Sections of one screen (Itinerary / Chat / Money). Tabs on a rule: the active one is
// marked by a heavy line that sits on it.
export function SegmentedTabs({ tabs, value, onChange, style }) {
  return (
    <View style={[styles.wrap, style]} role="tablist">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <Pressable key={t.id} onPress={() => onChange(t.id)} accessibilityRole="tab" aria-selected={on} style={({ hovered }) => [styles.seg, hovered && !on && styles.segHover, on && styles.segOn]}>
            <AppText variant="label" color={on ? colors.textHi : colors.textLo} numberOfLines={1}>{t.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: space.xs, borderBottomWidth: 1, borderBottomColor: colors.line },
  seg: { flexGrow: 1, minHeight: 46, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent', marginBottom: -1 },
  segHover: { borderBottomColor: colors.line },
  segOn: { borderBottomColor: colors.accent },
});
