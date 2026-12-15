// A timed walking route: each stop with the clock time you'd arrive, how long to allow,
// whether it's open then, and the walk between stops. Every time shown is derived from
// the moment engine (published hours + straight-line walking), and the screen that
// hosts this says they are estimates.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { clockAt, dwellFor } from '../../lib/moment/moment';
import { useLocale } from '../../providers/LocaleProvider';

export function durationText(mins, t) {
  if (mins < 60) return t('now.mins', { n: mins });
  const h = Math.floor(mins / 60);
  const m = Math.round((mins % 60) / 5) * 5;
  return m ? t('now.hm', { h, m: String(m).padStart(2, '0') }) : t('now.hours', { n: h });
}
export const catText = (cat, t) => t(`now.c_${cat ?? 'other'}`);

export function RouteTimeline({ stops, now, startLabel, onPressItem, compact = false }) {
  const { t } = useLocale();
  if (!stops?.length) return null;
  return (
    <View accessibilityRole="list" style={styles.wrap}>
      {startLabel ? (
        <View style={styles.row}>
          <View style={styles.timeCol}><AppText variant="num" color={colors.textLo}>{clockAt(now, 0)}</AppText></View>
          <View style={styles.rail}><View style={[styles.dot, styles.dotStart]} /><View style={styles.line} /></View>
          <AppText variant="label" color={colors.textLo} style={styles.startText}>{startLabel}</AppText>
        </View>
      ) : null}
      {stops.map((s, i) => {
        const tint = CATEGORY_COLORS[s.item.category] ?? CATEGORY_COLORS.other;
        const last = i === stops.length - 1;
        const stayMins = s.leaveMin - s.arriveMin || dwellFor(s.item.category);
        const status = s.isAnchor && !s.openNow ? null : (s.closesAt ? t('now.openUntil', { time: s.closesAt }) : (s.openNow ? t('now.openAllDay') : null));
        return (
          <View key={`${s.item.kind ?? 'venue'}-${s.item.id}`} accessibilityRole="listitem">
            {s.walkMins > 0 ? (
              <View style={styles.row}>
                <View style={styles.timeCol} />
                <View style={styles.rail}><View style={[styles.line, styles.lineWalk]} /></View>
                <AppText variant="caption" color={colors.textMute} style={styles.walkText}>{t('now.walk', { n: s.walkMins })}</AppText>
              </View>
            ) : null}
            <View style={styles.row}>
              <View style={styles.timeCol}>
                <AppText variant="num" color={colors.textHi}>{clockAt(now, s.arriveMin)}</AppText>
              </View>
              <View style={styles.rail}>
                <View style={[styles.dot, { backgroundColor: tint }]} />
                {!last ? <View style={styles.line} /> : null}
              </View>
              <Pressable
                onPress={onPressItem ? () => onPressItem(s.item) : undefined}
                accessibilityRole={onPressItem ? 'button' : undefined}
                accessibilityLabel={`${clockAt(now, s.arriveMin)}, ${s.item.title}, ${catText(s.item.category, t)}${status ? `, ${status}` : ''}`}
                style={({ pressed }) => [styles.card, compact && styles.cardCompact, pressed && styles.pressed]}
              >
                <CoverImage uri={s.item.imageUrl} style={[styles.thumb, compact && styles.thumbCompact]} fallbackColor={tint} />
                <View style={styles.cardText}>
                  <AppText variant="bodySemi" numberOfLines={1}>{s.item.title}</AppText>
                  <AppText variant="label" color={colors.textLo} numberOfLines={1}>
                    {catText(s.item.category, t)} · {t('now.allow', { d: durationText(stayMins, t) })}
                  </AppText>
                  {status ? <AppText variant="label" color={colors.success} numberOfLines={1}>{status}</AppText> : null}
                </View>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const DOT = 12;
const styles = StyleSheet.create({
  wrap: { marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  timeCol: { width: 48, paddingTop: 12, alignItems: 'flex-end', paddingRight: 8 },
  rail: { width: 20, alignItems: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, marginTop: 15, borderWidth: 2, borderColor: colors.bgBase },
  dotStart: { backgroundColor: colors.textLo },
  line: { flex: 1, width: 2, backgroundColor: colors.line, minHeight: 8 },
  lineWalk: { backgroundColor: 'transparent', borderLeftWidth: 2, borderStyle: 'dashed', borderColor: colors.textMute, width: 0 },
  startText: { paddingTop: 12, paddingBottom: space.sm, flex: 1 },
  walkText: { paddingVertical: 6, flex: 1 },
  card: { flex: 1, flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.sm, marginVertical: 4 },
  cardCompact: { padding: 6 },
  pressed: { opacity: 0.85 },
  thumb: { width: 64, height: 64, borderRadius: radius.sm },
  thumbCompact: { width: 48, height: 48 },
  cardText: { flex: 1, minWidth: 0, gap: 2 },
});
