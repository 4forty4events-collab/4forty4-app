// Discover's "Right now": places that are open at this moment AND for long enough to be
// worth heading to, fitted to the time of day, with the reason on every card. Leads
// into the Right now planner. Renders nothing until it has something true to say.
import React, { useMemo } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useMarketClock, useHoursVenues } from '../../lib/moment/hooks';
import { pickRightNow, clockAt } from '../../lib/moment/moment';
import { useLocation } from '../../providers/LocationProvider';
import { useLocale } from '../../providers/LocaleProvider';
import { useTaste } from '../../lib/taste/useTaste';
import { ForYouTag } from '../taste/TasteNote';
import { catText } from './RouteTimeline';

export function RightNowPanel({ market, onPressItem, onPlan }) {
  const { t } = useLocale();
  const { gutter, isDesktop, contentW } = useLayout();
  const now = useMarketClock(market);
  const { coords } = useLocation();
  const pool = useHoursVenues(market);
  const { taste } = useTaste();
  const res = useMemo(() => (pool.data ? pickRightNow(pool.data, { now, origin: coords, limit: 10, taste }) : null), [pool.data, now, coords, taste]);

  if (!res || res.picks.length < 2) return null;
  const cardW = isDesktop ? Math.min(260, (contentW - gutter * 2 - space.md * 3) / 4) : 200;

  return (
    <View style={styles.wrap}>
      <View style={[styles.head, { paddingHorizontal: gutter }]}>
        <View style={{ flex: 1 }}>
          <View style={styles.kicker}>
            <View style={styles.dot} />
            <AppText variant="caption" color={colors.accent}>{t('now.title').toUpperCase()} · {clockAt(now)}</AppText>
          </View>
          <AppText variant="title" accessibilityRole="header">{t(`now.h_${res.moment}`)}</AppText>
          <AppText variant="label" color={colors.textLo}>{t('now.panelSub')}</AppText>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md }}>
        {res.picks.map((p) => {
          const tint = CATEGORY_COLORS[p.item.category] ?? CATEGORY_COLORS.other;
          const until = p.closesAt ? t('now.openUntil', { time: p.closesAt }) : t('now.openAllDay');
          // How much of the next six hours it stays open: a visual for "you have time".
          const frac = p.closesInMins == null ? 1 : Math.max(0.08, Math.min(1, p.closesInMins / 360));
          return (
            <Pressable key={p.item.id} onPress={() => onPressItem(p.item)} accessibilityRole="button"
              accessibilityLabel={`${p.item.title}, ${catText(p.item.category, t)}, ${until}${p.walk ? `, ${t('now.walk', { n: p.walk })}` : ''}${p.forYou ? `, ${t('taste.tagA11y')}` : ''}`}
              style={({ pressed }) => [styles.card, { width: cardW }, pressed && { opacity: 0.85 }]}>
              <CoverImage uri={p.item.imageUrl} style={styles.img} fallbackColor={tint} />
              <View style={styles.body}>
                {p.forYou ? <ForYouTag /> : null}
                <AppText variant="bodySemi" numberOfLines={1}>{p.item.title}</AppText>
                <AppText variant="label" color={colors.textLo} numberOfLines={1}>{catText(p.item.category, t)}{p.walk ? ` · ${t('now.walk', { n: p.walk })}` : ''}</AppText>
                <View style={styles.window} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View style={[styles.windowFill, { width: `${frac * 100}%` }]} />
                </View>
                <AppText variant="label" color={colors.success} numberOfLines={1}>{until}</AppText>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: gutter }}>
        <Pressable onPress={onPlan} accessibilityRole="button" style={({ pressed }) => [styles.cta, pressed && { opacity: 0.85 }]}>
          <AppText variant="bodySemi" color={colors.onAccent}>{t('now.planNext')}  →</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: space.xl },
  head: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: space.md },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  card: { backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  img: { width: '100%', height: 112 },
  body: { padding: space.sm, gap: 3 },
  window: { height: 3, borderRadius: 2, backgroundColor: colors.line, marginTop: 4, overflow: 'hidden' },
  windowFill: { height: 3, borderRadius: 2, backgroundColor: colors.success },
  cta: { alignSelf: 'flex-start', marginTop: space.md, backgroundColor: colors.accent, paddingVertical: 10, paddingHorizontal: space.base, borderRadius: radius.pill },
});
