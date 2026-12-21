import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, StyleSheet, Animated } from 'react-native';
import { AppText, colors, space, useReducedMotion } from '../../lib/theme';
import { dur, ease } from '../../lib/motion';

// Sections of one screen (Itinerary / Chat / Money). Tabs on a rule: the active one is
// marked by a heavy line that slides to it, so a change of section is seen as movement
// along the same rail rather than a jump. Under Reduce Motion the line just moves.
export function SegmentedTabs({ tabs, value, onChange, style }) {
  const reduced = useReducedMotion();
  const [boxes, setBoxes] = useState({});
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  const box = boxes[value];

  useEffect(() => {
    if (!box) return;
    if (reduced || !placed.current) {
      x.setValue(box.x); w.setValue(box.w); placed.current = true;
      return;
    }
    // Width can't use the native driver, so both run on JS together; it's one bar.
    Animated.parallel([
      Animated.timing(x, { toValue: box.x, duration: dur.enter, easing: ease.standard, useNativeDriver: false }),
      Animated.timing(w, { toValue: box.w, duration: dur.enter, easing: ease.standard, useNativeDriver: false }),
    ]).start();
  }, [box?.x, box?.w, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.wrap, style]} role="tablist">
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <Pressable
            key={t.id}
            onPress={() => onChange(t.id)}
            onLayout={(e) => { const { x: bx, width } = e.nativeEvent.layout; setBoxes((b) => (b[t.id]?.x === bx && b[t.id]?.w === width ? b : { ...b, [t.id]: { x: bx, w: width } })); }}
            accessibilityRole="tab"
            aria-selected={on}
            style={({ hovered }) => [styles.seg, hovered && !on && styles.segHover]}
          >
            <AppText variant="label" color={on ? colors.textHi : colors.textLo} numberOfLines={1}>{t.label}</AppText>
          </Pressable>
        );
      })}
      {box ? <Animated.View pointerEvents="none" style={[styles.bar, { left: x, width: w }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: space.xs, borderBottomWidth: 1, borderBottomColor: colors.line },
  seg: { flexGrow: 1, minHeight: 46, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent', marginBottom: -1 },
  segHover: { borderBottomColor: colors.line },
  bar: { position: 'absolute', bottom: -1, height: 3, backgroundColor: colors.accent },
});
