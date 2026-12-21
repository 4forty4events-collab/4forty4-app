// Place page: "Make an evening of it". From this place, the next two stops a short walk
// away that will be open when you'd get there, timed. If this place is closed right now,
// the route starts from its door instead of pretending you're inside.
import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { RouteTimeline } from './RouteTimeline';
import { useMarketClock, useHoursVenues } from '../../lib/moment/hooks';
import { buildChain, openFor, dwellFor, clockAt, momentOf } from '../../lib/moment/moment';
import { useLocale } from '../../providers/LocaleProvider';

export function EveningFromHere({ item, onPressItem, onPlanMore }) {
  const { t } = useLocale();
  const now = useMarketClock(item?.market);
  const isVenue = item?.kind === 'venue' && item?.latitude != null && item?.longitude != null;
  const pool = useHoursVenues(item?.market, { enabled: isVenue });

  const openHere = isVenue ? !!openFor(item.hours, now, 20) : false;
  const chain = useMemo(() => {
    if (!isVenue || !pool.data) return null;
    return openHere
      ? buildChain({ anchor: item, candidates: pool.data, now, maxStops: 2, maxLegM: 900 })
      : buildChain({ origin: { lat: item.latitude, lng: item.longitude }, candidates: pool.data.filter((v) => v.id !== item.id), now, maxStops: 2, maxLegM: 900 });
  }, [isVenue, pool.data, openHere, item, now]);

  if (!isVenue || !chain) return null;
  const next = chain.stops.filter((s) => !s.isAnchor);
  if (!next.length) return null;

  const mo = momentOf(now).key;
  const title = mo === 'evening' || mo === 'late' || mo === 'night' ? t('now.eveningTitleEve') : t('now.eveningTitle');
  const startLabel = openHere
    ? t('now.leaveBy', { time: clockAt(now, dwellFor(item.category)) })
    : t('now.closedHere', { place: item.title });

  return (
    <View style={styles.wrap}>
      <AppText variant="heading" accessibilityRole="header">{title}</AppText>
      <AppText variant="label" color={colors.textLo}>{t('now.eveningSub')}</AppText>
      <RouteTimeline stops={next} now={now} startLabel={startLabel} onPressItem={onPressItem} compact />
      <Pressable onPress={onPlanMore} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.8 }]}>
        <AppText variant="label" color={colors.accent2}>{t('now.planMore')} →</AppText>
      </Pressable>
      <AppText variant="caption" color={colors.textMute}>{t('now.estimates')}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.xl, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: tint(colors.accent, 0.05) },
  more: { alignSelf: 'flex-start', paddingVertical: space.sm, marginTop: space.xs },
});
