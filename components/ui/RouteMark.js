import React from 'react';
import Svg, { Line, Rect, Path, Circle } from 'react-native-svg';
import { View } from 'react-native';
import { colors, useMirrored } from '../../lib/theme';

// Purday's signature: the logo's ribbon laid flat, a line of square stops ending in a pin.
// It always counts something real, one mark per stop, `done` of them filled.
const MAX = 9;
const GAP = 20;

export function RouteMark({ stops, done = 0, color = colors.accent, style }) {
  const mirrored = useMirrored();
  if (!stops) return null;
  const n = Math.min(stops, MAX);
  const w = (n - 1) * GAP + 18;
  return (
    <View style={[mirrored && { transform: [{ scaleX: -1 }] }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={w} height={22}>
        {n > 1 ? <Line x1={5} y1={13} x2={w - 9} y2={13} stroke={color} strokeWidth={2} /> : null}
        {Array.from({ length: n - 1 }, (_, i) => (
          <Rect key={i} x={i * GAP + 1} y={9} width={8} height={8} fill={i < done ? color : colors.bgBase} stroke={color} strokeWidth={2} />
        ))}
        <Path d={`M${w - 9} 21 C ${w - 9} 21, ${w - 16} 13, ${w - 16} 8 A7 7 0 0 1 ${w - 2} 8 C ${w - 2} 13, ${w - 9} 21, ${w - 9} 21 Z`} fill={color} />
        <Circle cx={w - 9} cy={8} r={2.4} fill={colors.bgBase} />
      </Svg>
    </View>
  );
}
