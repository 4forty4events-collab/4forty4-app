// Discover by the time of day: what suits this part of the day and is open now, then what
// suits the next one and will be open. Every reason on a card is a fact we hold; a night place
// whose hours nobody publishes says so. Night is a list on a dark ground, each place with its photo.
import React, { useCallback, useMemo } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { Button } from '../ui/Button';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useMarketClock, useDayPlaces } from '../../lib/moment/hooks';
import { clockAt, walkMins } from '../../lib/moment/moment';
import { dayAhead } from '../../lib/time/dayParts';
import { haversineM } from '../../lib/geo';
import { isForYou, tasteFit } from '../../lib/taste/taste';
import { useLocation } from '../../providers/LocationProvider';
import { useLocale } from '../../providers/LocaleProvider';
import { useTaste } from '../../lib/taste/useTaste';
import { ForYouTag } from '../taste/TasteNote';
import { catText } from './RouteTimeline';

function Section({ s, now, onPressItem, taste }) {
  const { t } = useLocale(); const { gutter, isDesktop, contentW } = useLayout(); const night = s.part === 'tonight';
  const cardW = isDesktop ? Math.min(260, (contentW - gutter * 2 - space.md * 3) / 4) : 200;
  const line = (p) => (p.open.state === 'unknown' ? t('dp.hours') : !s.now ? t('dp.opens') : p.open.closesInMins == null ? t('now.openAllDay') : t('now.openUntil', { time: clockAt(now, p.open.closesInMins) }));
  const kind = (p) => [night && p.reasons.length ? null : catText(p.item.category, t), ...p.reasons.slice(0, 2).map((r) => t(`dp.w_${r}`)), s.now && p.distM != null && p.distM <= 2500 ? t('now.walk', { n: walkMins(p.distM) }) : null].filter(Boolean).join(' · ');
  return (
    <View style={[styles.wrap, night && styles.night]}>
      <View style={[styles.head, { paddingHorizontal: gutter }]}>
        <AppText variant="title" accessibilityRole="header" color={night ? colors.onPhoto : undefined}>{t(`dp.h_${s.part}`)}</AppText>
        <AppText variant="meta" color={night ? colors.onPhotoLo : colors.textLo}>{s.now ? t('dp.sub', { time: clockAt(now) }) : t('dp.subNext')}</AppText>
      </View>
      {night ? (
        <View style={[isDesktop && styles.cols, { paddingHorizontal: gutter }]}>
          {s.picks.map((p) => (
            <Pressable key={p.item.id} onPress={() => onPressItem(p.item)} accessibilityRole="button" style={({ pressed }) => [styles.line, isDesktop && styles.col, pressed && { opacity: 0.8 }]}>
              {p.item.imageUrl ? <CoverImage uri={p.item.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[p.item.category] ?? CATEGORY_COLORS.other} /> : null}
              <View style={{ flex: 1, minWidth: 0 }}><AppText variant="heading" color={colors.onPhoto} numberOfLines={1}>{p.item.title}</AppText><AppText variant="meta" color={colors.onPhotoLo} numberOfLines={1}>{kind(p)}</AppText></View>
              <AppText variant="label" color={p.open.state === 'unknown' ? colors.onPhotoLo : colors.mark} style={styles.when}>{line(p)}</AppText>
            </Pressable>
          ))}
          {s.picks.some((p) => p.open.state === 'unknown') ? <AppText variant="meta" color={colors.onPhotoLo} style={styles.note}>{t('dp.check')}</AppText> : null}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md }}>
          {s.picks.map((p) => (
            <Pressable key={p.item.id} onPress={() => onPressItem(p.item)} accessibilityRole="button" accessibilityLabel={`${p.item.title}, ${kind(p)}, ${line(p)}`} style={({ pressed }) => [{ width: cardW }, pressed && { opacity: 0.85 }]}>
              <CoverImage uri={p.item.imageUrl} label={kind(p)} style={styles.img} fallbackColor={CATEGORY_COLORS[p.item.category] ?? CATEGORY_COLORS.other} />
              <View style={styles.body}>
                {isForYou(taste, p.item.category) ? <ForYouTag /> : null}
                <AppText variant="heading" numberOfLines={1}>{p.item.title}</AppText>
                <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{kind(p)}</AppText>
                <AppText variant="label" color={colors.success} numberOfLines={1}>{line(p)}</AppText>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export function RightNowPanel({ market, onPressItem, onPlan }) {
  const { t } = useLocale(); const { gutter } = useLayout(); const now = useMarketClock(market); const { coords } = useLocation(); const pool = useDayPlaces(market); const { taste } = useTaste();
  const distance = useCallback((p) => (coords && p.latitude != null ? haversineM(coords, { lat: p.latitude, lng: p.longitude }) : null), [coords]);
  const parts = useMemo(() => (pool.data ? dayAhead(pool.data, { now, distance, boost: (p) => tasteFit(taste, p.category) * 1.5 }) : []), [pool.data, now, distance, taste]);
  if (!parts.length) return null;
  return (
    <View>
      {parts.map((s) => <Section key={s.part} s={s} now={now} onPressItem={onPressItem} taste={taste} />)}
      <View style={{ paddingHorizontal: gutter, marginBottom: space.xxl }}><Button full={false} label={t('now.planNext')} onPress={onPlan} style={styles.cta} /></View>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { marginBottom: space.xl }, head: { marginBottom: space.md }, img: { width: '100%', height: 132, borderRadius: radius.sm }, body: { paddingTop: 10, gap: 3 }, cta: { alignSelf: 'flex-start' },
  night: { backgroundColor: colors.shade, paddingVertical: space.xl }, cols: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl }, col: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.base, minHeight: 60, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.glassBorder }, when: { flexShrink: 0 }, thumb: { width: 56, height: 56, borderRadius: radius.sm }, note: { width: '100%', paddingTop: space.md },
});
