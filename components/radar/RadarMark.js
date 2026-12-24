import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Circle, Line, Defs, LinearGradient, Stop, Path } from 'react-native-svg';
import { useReducedMotion, colors } from '../../lib/theme';

// Radar's mark: the two-ring scope with a sweep, as the Radar icon draws it, plus a slow
// scan. The sweep turns once every 4 s; with reduced motion it stands still. Sized for a
// row or card (default 36), not a hero.
export function RadarMark({ size = 36, color = colors.mark, animate = true }) {
  const reduced = useReducedMotion();
  const spin = useRef(new Animated.Value(0)).current;
  const moving = animate && !reduced;

  useEffect(() => {
    if (!moving) return undefined;
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 4000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [moving, spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const sw = size >= 32 ? 1.6 : 1.8;

  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
        <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={sw} fill="none" />
        <Circle cx={12} cy={12} r={5.4} stroke={color} strokeWidth={sw} fill="none" opacity={0.7} />
        <Circle cx={12} cy={12} r={1.6} fill={color} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, moving ? { transform: [{ rotate }] } : null]} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Defs>
            <LinearGradient id="radarSweep" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={color} stopOpacity="0" />
              <Stop offset="1" stopColor={color} stopOpacity="0.45" />
            </LinearGradient>
          </Defs>
          {/* a 50-degree wedge trailing the sweep line */}
          <Path d="M12 12 L12 2 A10 10 0 0 1 19.66 5.57 Z" fill="url(#radarSweep)" />
          <Line x1={12} y1={12} x2={19.07} y2={4.93} stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
