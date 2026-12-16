// Decide tab: "Ideas around your plan". For each stop, a couple of places a short walk
// away that make a good next move — open when that stop ends, on the outing's own day,
// when the stop has a time. One tap suggests an idea for the group to vote on.
import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useHoursVenues } from '../../lib/moment/hooks';
import { aroundPlan } from '../../lib/moment/moment';
import { useShortlist, useProposeCandidate } from '../../lib/coordination/shortlist';
import { useLocale } from '../../providers/LocaleProvider';
import { catText } from '../moment/RouteTimeline';

export function AroundPlanPanel({ tripId, market, items, isMember, onOpen }) {
  const { t } = useLocale();
  const pool = useHoursVenues(market ?? 'DZ', { enabled: (items?.length ?? 0) > 0 });
  const shortlist = useShortlist(tripId, isMember);
  const propose = useProposeCandidate(tripId);

  const suggested = useMemo(() => new Set((shortlist.data?.candidates ?? []).filter((c) => c.listing.kind === 'venue').map((c) => c.listing.id)), [shortlist.data]);
  const groups = useMemo(() => {
    if (!pool.data || !items?.length) return [];
    const stops = items
      .filter((i) => i.lat != null && i.lng != null)
      .map((i) => ({ id: i.id, title: i.title, category: i.category, lat: i.lat, lng: i.lng, dayDate: i.dayDate, startTime: i.startTime, durationMins: i.durationMins }));
    const planned = new Set(items.map((i) => i.targetId).filter(Boolean));
    return aroundPlan({ stops, pool: pool.data, exclude: planned });
  }, [pool.data, items]);

  if (!groups.length) return null;
  const anyUntimed = groups.some((g) => !g.timed);

  return (
    <View style={styles.wrap}>
      <AppText variant="heading" accessibilityRole="header">{t('now.aroundTitle')}</AppText>
      <AppText variant="label" color={colors.textLo}>{t('now.aroundSub')}</AppText>
      {groups.map((g) => (
        <View key={g.stop.id} style={styles.group}>
          <AppText variant="caption" color={colors.textMute} style={styles.groupHead}>
            {(g.timed ? t('now.afterStop', { stop: g.stop.title, time: g.after }) : t('now.nearStop', { stop: g.stop.title })).toUpperCase()}
          </AppText>
          {g.ideas.map((idea) => {
            const it = idea.item;
            const done = suggested.has(it.id) || (propose.isSuccess && propose.variables?.listing?.id === it.id);
            const busy = propose.isPending && propose.variables?.listing?.id === it.id;
            const status = idea.closesAt ? t('now.openUntil', { time: idea.closesAt }) : idea.openAllDay ? t('now.openAllDay') : null;
            return (
              <View key={it.id} style={styles.row}>
                <Pressable onPress={() => onOpen(it)} accessibilityRole="button" accessibilityLabel={`${it.title}, ${catText(it.category, t)}, ${t('now.walk', { n: idea.walkMins })}${status ? `, ${status}` : ''}`} style={({ pressed }) => [styles.main, pressed && { opacity: 0.8 }]}>
                  <CoverImage uri={it.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="bodySemi" numberOfLines={1}>{it.title}</AppText>
                    <AppText variant="label" color={colors.textLo} numberOfLines={1}>{catText(it.category, t)} · {t('now.walk', { n: idea.walkMins })}</AppText>
                    {status ? <AppText variant="label" color={colors.success} numberOfLines={1}>{status}</AppText> : null}
                  </View>
                </Pressable>
                {isMember ? (
                  <Pressable
                    onPress={() => !done && propose.mutate({ listing: { kind: 'venue', id: it.id } })}
                    disabled={done || busy}
                    accessibilityRole="button"
                    accessibilityLabel={done ? t('now.suggested') : t('now.suggestA11y', { place: it.title })}
                    aria-pressed={done}
                    style={({ pressed }) => [styles.suggest, done && styles.suggestDone, pressed && { opacity: 0.8 }]}
                  >
                    <AppText variant="label" color={done ? colors.textLo : colors.onAccent}>{done ? `✓ ${t('now.suggested')}` : busy ? '…' : t('now.suggest')}</AppText>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
      {anyUntimed ? <AppText variant="caption" color={colors.textMute} style={{ marginTop: space.sm }}>{t('now.untimedNote')}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.xl, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  group: { marginTop: space.md, gap: space.sm },
  groupHead: { letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 },
  thumb: { width: 52, height: 52, borderRadius: radius.sm },
  suggest: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
  suggestDone: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line },
});
