// "Tonight": places open this evening by the hours they publish, and tonight's events. Practical and
// nothing else. A night place that publishes no hours is listed apart, as somewhere to call first.
import React, { useEffect } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { clockAt } from '../../lib/moment/moment';
import { useLocale } from '../../providers/LocaleProvider';
import { catText } from '../moment/RouteTimeline';
import { reasonLine } from '../../lib/experience/words';
import { noteShown } from '../../lib/experience/memory';
import { dayKey } from '../../lib/experience/compose';
import { eventClock } from '../../lib/experience/events';

export function Tonight({ night, events = [], now, located, personal, onPressItem, onSeeAll }) {
  const { t, language } = useLocale(); const { gutter, isDesktop } = useLayout(); const ids = night.open.map((r) => r.item.id).join();
  useEffect(() => { if (personal && ids) noteShown(ids.split(','), dayKey(now)); }, [ids, personal]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!night.open.length && !night.unsure.length && !events.length) return null;
  const until = (r) => (r.open.closesInMins == null ? t('now.openAllDay') : t(r.nowOpen ? 'now.openUntil' : 'xp.until', { time: clockAt(r.open.at, r.open.closesInMins) }));
  const kind = (r) => [catText(r.item.category, t), reasonLine(r, t, { language, max: 1 }) || null, located && r.km != null ? t('dp.km', { n: r.km.toLocaleString(language, { maximumFractionDigits: r.km < 10 ? 1 : 0 }) }) : null].filter(Boolean).join(' · ');
  const Line = ({ item, sub, when, sure }) => (
    <Pressable onPress={() => onPressItem(item)} accessibilityRole="button" style={({ pressed }) => [styles.line, isDesktop && styles.col, pressed && { opacity: 0.8 }]}>
      <CoverImage uri={item.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="heading" color={colors.onPhoto} numberOfLines={1}>{item.title}</AppText>
        <AppText variant="meta" color={colors.onPhotoLo} numberOfLines={1}>{sub}</AppText>
        <AppText variant="label" color={sure ? colors.mark : colors.onPhotoLo} numberOfLines={1}>{when}</AppText>
      </View>
    </Pressable>
  );
  return (
    <View style={styles.wrap}>
      <View style={[styles.head, { paddingHorizontal: gutter }]}>
        <View style={styles.headRow}>
          <AppText variant="title" accessibilityRole="header" color={colors.onPhoto} style={{ flex: 1 }}>{t('dp.h_tonight')}</AppText>
          {night.total > night.open.length ? <Pressable onPress={onSeeAll} accessibilityRole="button" hitSlop={12}><AppText variant="label" color={colors.mark}>{t('discover.seeAll')}</AppText></Pressable> : null}
        </View>
        <AppText variant="meta" color={colors.onPhotoLo}>{t(now.getHours() >= 20 || now.getHours() < 5 ? 'xp.tonightNow' : 'xp.tonightLater', { time: clockAt(now) })}</AppText>
      </View>
      <View style={[isDesktop && styles.cols, { paddingHorizontal: gutter }]}>
        {events.map((e) => <Line key={e.id} item={e} sub={[t('place.kindEvent'), e.venueName || e.city].filter(Boolean).join(' · ')} when={eventClock(e, language)} sure />)}
        {night.open.map((r) => <Line key={r.item.id} item={r.item} sub={kind(r)} when={until(r)} sure />)}
      </View>
      {night.unsure.length ? (
        <View style={[styles.unsure, { paddingHorizontal: gutter }]}>
          <AppText variant="heading" color={colors.onPhoto}>{t('xp.unsure')}</AppText>
          <AppText variant="meta" color={colors.onPhotoLo}>{t('dp.check')}</AppText>
          <View style={isDesktop && styles.cols}>{night.unsure.map((r) => <Line key={r.item.id} item={r.item} sub={kind(r)} when={t('dp.hours')} />)}</View>
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.shade, paddingVertical: space.xl, marginBottom: space.xxl }, head: { marginBottom: space.md }, headRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  cols: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl }, col: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%' }, unsure: { paddingTop: space.xl, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.base, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.glassBorder }, thumb: { width: 72, height: 72, borderRadius: radius.sm },
});
