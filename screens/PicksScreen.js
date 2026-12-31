// One "best for…" list: every place on it says what put it there, and the page says what we don't know.
import React, { useMemo } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useMarketClock } from '../lib/moment/hooks';
import { useExperiencePool, useHere } from '../lib/experience/hooks';
import { PICKS, pickList, pickOf } from '../lib/experience/picks';
import { reasonText, townOf } from '../lib/experience/words';
import { openAt } from '../lib/time/dayParts';
import { clockAt } from '../lib/moment/moment';
import { CATEGORY_COLORS } from '../lib/categories';
import { CoverImage } from '../components/ui/CoverImage';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { AppText, colors, space, radius, useLayout, CONTENT_MAX } from '../lib/theme';
import { leave } from '../lib/leave';

export default function PicksScreen({ navigation, route }) {
  const { market } = useMarket(); const { t, language } = useLocale(); const now = useMarketClock(market); const { isDesktop, gutter, contentW } = useLayout(); const key = pickOf(route.params?.list) ? route.params.list : 'date';
  const pool = useExperiencePool(market); const here = useHere(market, pool.data); const minute = Math.floor(now.getTime() / 600e3);
  const rows = useMemo(() => (pool.data ? pickList(key, pool.data, { now, centre: here.centre }) : null), [pool.data, key, here, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const pad = { paddingHorizontal: isDesktop ? gutter + Math.max(0, (contentW - CONTENT_MAX) / 2) : space.base };
  const hours = (r) => { if (r.open) return r.open.closesInMins == null ? t('now.openAllDay') : t(r.nowOpen ? 'now.openUntil' : 'xp.until', { time: clockAt(r.open.at, r.open.closesInMins) }); const o = openAt(r.item, now, 1); return o.state === 'unknown' ? t(o.air ? 'dp.air' : 'dp.hours') : o.state === 'closed' ? t('xp.closedNow') : o.closesInMins == null ? t('now.openAllDay') : t('now.openUntil', { time: clockAt(now, o.closesInMins) }); };
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.bar}><Pressable onPress={() => leave(navigation)} accessibilityRole="button" accessibilityLabel={t('srch.back')} style={styles.back}><Icon name="back" size={24} color={colors.textHi} /></Pressable></View>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <View style={[pad, { gap: 4 }]}>
          <AppText variant="display" accessibilityRole="header">{t(`xp.p_${key}`)}</AppText>
          <AppText variant="body" color={colors.textLo}>{t(`xp.pb_${key}`)}</AppText>
          <AppText variant="meta" color={colors.textLo}>{t('xp.how')}</AppText>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, pad]}>{PICKS.map((d) => <Chip key={d.key} label={t(`xp.p_${d.key}`)} selected={d.key === key} onPress={() => navigation.setParams({ list: d.key })} />)}</ScrollView>
        {pool.isError ? <View style={[pad, { gap: space.md, alignItems: 'flex-start' }]}><AppText variant="body">{t('now.error')}</AppText><Button full={false} label={t('now.retry')} onPress={() => pool.refetch()} /></View> : !rows ? <View style={[styles.wait, { marginHorizontal: space.base }]} /> : rows.length === 0 ? <AppText variant="body" color={colors.textLo} style={pad}>{t('xp.none')}</AppText> : (
          <View style={[pad, isDesktop && styles.cols]}>
            {rows.map((r) => (
              <Pressable key={r.item.id} onPress={() => navigation.navigate('ListingDetail', { item: r.item })} accessibilityRole="button" style={({ pressed }) => [styles.row, isDesktop && styles.col, pressed && { opacity: 0.8 }]}>
                <CoverImage uri={r.item.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[r.item.category] ?? CATEGORY_COLORS.other} />
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <AppText variant="heading" numberOfLines={2}>{r.item.title}</AppText>
                  <AppText variant="label" color={colors.accent}>{r.reasons.slice(0, 3).map((x) => reasonText(x, r.item, t, { language, km: r.km })).join(' · ')}</AppText>
                  <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{[r.item.category ? t(`now.c_${r.item.category}`) : null, townOf(r.item, t), pickOf(key).far && r.km != null ? t('dp.km', { n: Math.round(r.km).toLocaleString(language) }) : null].filter(Boolean).join(' · ')}</AppText>
                  <AppText variant="meta" color={colors.textLo}>{hours(r)}</AppText>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, bar: { paddingHorizontal: space.sm }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, chips: { gap: space.sm, paddingVertical: space.lg, alignItems: 'center' }, wait: { height: 320, backgroundColor: colors.bgElevated2, borderRadius: radius.sm },
  cols: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl }, col: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%' }, row: { flexDirection: 'row', gap: space.base, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line }, thumb: { width: 112, height: 96, borderRadius: radius.sm },
});
