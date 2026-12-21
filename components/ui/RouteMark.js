import React, { useEffect, useRef } from 'react';
import Svg, { Line, Rect, Path } from 'react-native-svg';
import { Animated, View, StyleSheet } from 'react-native';
import { colors, useMirrored, useReducedMotion } from '../../lib/theme';
import { dur, ease, ND } from '../../lib/motion';

// Purday's signature: the logo's ribbon laid flat, a line of square stops ending in a pin.
// It always counts something real, one mark per stop, `done` of them filled.
//
// `joined`: the last stop has just been added. It arrives along the line and lands lime,
// the one moment the route itself moves (Add to outing). Static under Reduce Motion.
const MAX = 9;
const GAP = 20;
const SQ = 8;

const pinPath = (w) => `M${w - 9} 21 L${w - 15.2} 13.4 A7 7 0 1 1 ${w - 2.8} 13.4 Z M${w - 11.2} 5.6 H${w - 6.8} V10 H${w - 11.2} Z`;

export function RouteMark({ stops, done = 0, joined = false, color = colors.accent, style }) {
  const mirrored = useMirrored();
  const reduced = useReducedMotion();
  const p = useRef(new Animated.Value(joined && !reduced ? 0 : 1)).current;
  useEffect(() => {
    if (!joined || reduced) return undefined;
    const a = Animated.timing(p, { toValue: 1, duration: dur.emphasis, delay: 120, easing: ease.settle, useNativeDriver: ND });
    a.start();
    return () => a.stop();
  }, [joined, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!stops) return null;
  const n = Math.min(stops, MAX);
  const w = (n - 1) * GAP + 18;
  const fresh = joined ? n - 2 : -1; // index of the square that just joined
  return (
    <View style={[mirrored && { transform: [{ scaleX: -1 }] }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={w} height={22}>
        {n > 1 ? <Line x1={5} y1={13} x2={w - 9} y2={13} stroke={color} strokeWidth={2} /> : null}
        {Array.from({ length: n - 1 }, (_, i) => (i === fresh ? null : (
          <Rect key={i} x={i * GAP + 1} y={9} width={SQ} height={SQ} fill={i < done ? color : colors.bgBase} stroke={color} strokeWidth={2} />
        )))}
        <Path d={pinPath(w)} fill={color} fillRule="evenodd" />
      </Svg>
      {fresh >= 0 ? (
        <Animated.View
          style={[styles.fresh, {
            left: fresh * GAP, borderColor: color,
            opacity: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateX: p.interpolate({ inputRange: [0, 1], outputRange: [GAP, 0] }) },
              { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
            ],
          }]}
        />
      ) : null}
    </View>
  );
}

// The loading mark: the same route, its stops filling one after another. Used wherever
// the app is fetching; under Reduce Motion the stops simply sit there, half filled.
export function RouteLoader({ color = colors.accent, size = 1 }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(Animated.timing(v, { toValue: 3, duration: 1500, easing: ease.standard, useNativeDriver: ND }));
    loop.start();
    return () => loop.stop();
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = size;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * s }}>
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: 9 * s, height: 9 * s, borderWidth: 2, borderColor: color, backgroundColor: color,
            opacity: reduced ? (i === 0 ? 1 : 0.25) : v.interpolate({ inputRange: [0, i, i + 0.5, i + 1, 3], outputRange: [0.2, 0.2, 1, 0.2, 0.2], extrapolate: 'clamp' }),
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fresh: { position: 'absolute', top: 8, width: SQ + 2, height: SQ + 2, backgroundColor: colors.mark, borderWidth: 2 },
});
