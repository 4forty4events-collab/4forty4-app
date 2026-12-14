import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { colors } from '../../lib/theme';

// A breathing dot for the LIVE state.
//
// Motion here is a STATUS LIGHT, not decoration (Design Bible §7): the dot pulses only
// while an outing is genuinely live, so movement on the screen always means the same
// thing. If everything animated, the signal would be worth nothing — which is why this
// component takes `animate` rather than deciding for itself, and why the caller passes
// false under Reduce Motion.
//
// The animation is driven with useNativeDriver so it runs on the UI thread and does not
// compete with the itinerary list for JS frames.

export function LiveDot({ animate = true, size = 8, color = colors.success }) {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animate) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.35, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, pulse]);

  return (
    <Animated.View
      style={[styles.dot, { width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: pulse }]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

const styles = StyleSheet.create({
  dot: {},
});
