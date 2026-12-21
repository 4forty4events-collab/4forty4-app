import React, { useEffect, useRef } from 'react';
import { View, Animated, Easing, Pressable, StyleSheet } from 'react-native';
import Svg, { Circle, Line, Defs, RadialGradient, Stop } from 'react-native-svg';
import { AppText, colors, useReducedMotion } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { blipPosition } from '../../lib/radar/radarModel';
import { useLocale } from '../../providers/LocaleProvider';
import { formatDistance } from '../../lib/geo';

// Radar's signature: a sonar scope where every blip is a REAL result, placed by its true
// bearing and distance from where you stand (north up). Places whose location is only
// approximate are not plotted — a dot in the wrong place is worse than no dot. A sweep
// line turns while a scan is running; with reduce-motion on, it's a static scope.

export function RadarScope({ size = 300, radiusM, results = [], scanning = false, selectedKey = null, onSelect }) {
  const { t } = useLocale();
  const reduced = useReducedMotion();
  const sweep = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduced || !scanning) { sweep.stopAnimation(); return undefined; }
    sweep.setValue(0);
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [scanning, reduced, sweep]);

  const half = size / 2;
  const plotted = results
    .map((r) => ({ r, p: blipPosition(r, radiusM, size) }))
    .filter((x) => x.p)
    .slice(0, 90);

  const ringLabels = [0.5, 1].map((f) => ({ f, text: formatDistance(radiusM * f) }));

  return (
    <View
      style={[styles.wrap, { width: size, height: size }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("radar.scopeA11y", { n: plotted.length, d: formatDistance(radiusM) })}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="scopeBg" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={colors.accent} stopOpacity={0.10} />
            <Stop offset="100%" stopColor={colors.bgElevated} stopOpacity={0.0} />
          </RadialGradient>
        </Defs>
        <Circle cx={half} cy={half} r={half - 1} fill="url(#scopeBg)" stroke={colors.line} strokeWidth={1} />
        <Circle cx={half} cy={half} r={(half - 10) * 0.5} fill="none" stroke={colors.line} strokeWidth={1} strokeDasharray="3 5" />
        <Circle cx={half} cy={half} r={half - 10} fill="none" stroke={colors.line} strokeWidth={1} />
        <Line x1={half} y1={8} x2={half} y2={size - 8} stroke={colors.line} strokeWidth={0.6} />
        <Line x1={8} y1={half} x2={size - 8} y2={half} stroke={colors.line} strokeWidth={0.6} />
      </Svg>

      {!reduced && scanning ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, {
            transform: [{ rotate: sweep.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
          }]}
        >
          <View style={[styles.sweep, { left: half - 1, height: half - 10, top: 10 }]} />
        </Animated.View>
      ) : null}

      <AppText variant="caption" color={colors.textMute} style={[styles.north, { left: half - 4 }]}>N</AppText>
      {ringLabels.map(({ f, text }) => (
        <AppText key={f} variant="caption" color={colors.textMute} style={[styles.ringLabel, { left: half + (half - 10) * f - 34, top: half + 3 }]}>
          {text}
        </AppText>
      ))}

      {plotted.map(({ r, p }) => {
        const on = r.key === selectedKey;
        const c = r.origin === 'osm' ? colors.textLo : (CATEGORY_COLORS[r.category] ?? CATEGORY_COLORS.other ?? colors.accent2);
        const s = on ? 16 : r.kind === 'event' || r.isGem ? 11 : 8;
        return (
          <Pressable
            key={r.key}
            onPress={() => onSelect?.(r)}
            hitSlop={10}
            // A pointer shortcut only: every plotted place is also a full-size, labelled
            // row in the Radar list beside the scope, which is the accessible path.
            focusable={false}
            tabIndex={-1}
            aria-hidden
            style={[styles.blip, {
              left: p.x - s / 2, top: p.y - s / 2, width: s, height: s, borderRadius: s / 2,
              backgroundColor: c,
              borderWidth: on ? 2 : r.kind === 'event' ? 2 : 0,
              borderColor: on ? colors.textHi : colors.accent,
              opacity: r.origin === 'osm' ? 0.7 : 1,
            }]}
          />
        );
      })}

      {/* You */}
      <View pointerEvents="none" style={[styles.you, { left: half - 7, top: half - 7 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'center' },
  sweep: { position: 'absolute', width: 2, backgroundColor: colors.accent, opacity: 0.55, borderRadius: 1 },
  north: { position: 'absolute', top: 0 },
  ringLabel: { position: 'absolute', fontSize: 10 },
  blip: { position: 'absolute' },
  you: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bgBase },
});
