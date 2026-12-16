// The day under a post: the outing it came from, stop by stop, with "Try this day".
// Only rendered for public outings (lib/social/dayHooks), so it's always a route the
// owner chose to share.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { CATEGORY_COLORS } from '../../lib/categories';

const MAX = 5;

export function DayRibbon({ day, onTry }) {
  const { t } = useLocale();
  if (!day?.stops?.length) return null;
  const shown = day.stops.slice(0, MAX);
  const more = day.stops.length - shown.length;
  return (
    <View style={styles.wrap}>
      <AppText variant="label" color={colors.textLo} numberOfLines={1}>{t('day.theDay', { title: day.title, n: day.stops.length })}</AppText>
      <View style={styles.route}>
        {shown.map((s, i) => (
          <View key={`${i}-${s.name}`} style={styles.stop}>
            <View style={styles.rail}>
              <View style={[styles.dot, { backgroundColor: CATEGORY_COLORS[s.category] ?? colors.accent2 }]} />
              {i < shown.length - 1 || more > 0 ? <View style={styles.line} /> : null}
            </View>
            <AppText variant="label" color={s.time ? colors.accent2 : colors.textMute} style={styles.time}>{s.time ?? '—'}</AppText>
            <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{s.name}</AppText>
          </View>
        ))}
        {more > 0 ? <AppText variant="caption" color={colors.textMute} style={styles.more}>{t('day.more', { n: more })}</AppText> : null}
      </View>
      <Pressable onPress={() => onTry?.(day.tripId)} accessibilityRole="button" accessibilityLabel={t('day.tryA11y', { title: day.title })} style={styles.try} hitSlop={4}>
        <Icon name="directions" size={15} color={colors.accent} />
        <AppText variant="label" color={colors.accent}>{t('day.try')}</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, gap: space.sm },
  route: { gap: 0 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
  rail: { width: 10, alignItems: 'center', alignSelf: 'stretch', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  line: { position: 'absolute', top: '62%', bottom: '-38%', width: 1.5, backgroundColor: colors.line },
  time: { width: 44 },
  name: { flex: 1 },
  more: { marginStart: 10 + space.sm + 44 + space.sm },
  try: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 },
});
