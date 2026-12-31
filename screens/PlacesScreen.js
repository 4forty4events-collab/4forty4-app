// "View all": every place of one of Discover's lists, narrowed by kind, order and "open now".
// The whole state is in the address, so a refresh, Back or a shared link gives the same page.
import React, { useMemo, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocation } from '../providers/LocationProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useMarketClock } from '../lib/moment/hooks';
import { useCategoryFacets } from '../lib/discovery/hooks/useCategoryFacets';
import { listOf, listQuery, SORTS, CATEGORIES } from '../lib/discovery/lists';
import { openNowFilter } from '../lib/search/intents';
import { DiscoveryList } from '../components/discovery/DiscoveryList';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { AppText, colors, space, useLayout, CONTENT_MAX } from '../lib/theme';
import { leave } from '../lib/leave';
import { cityAt } from '../lib/places/cities';
import { useCityRows } from '../lib/places/useCityRows';

export default function PlacesScreen({ navigation, route }) {
  const { market } = useMarket(); const { t } = useLocale(); const { coords, request } = useLocation(); const now = useMarketClock(market); const { isDesktop, gutter, contentW } = useLayout();
  const p = route.params ?? {}; const list = useMemo(() => listOf(p.list, market), [p.list, market]); const { data: facets = [] } = useCategoryFacets(market); const { data: rows } = useCityRows(market, !!list.city);
  // On a city's page, only the kinds that city has.
  const has = useMemo(() => (list.city ? new Set((rows ?? []).filter((v) => cityAt(v.latitude, v.longitude)?.key === list.city.key).map((v) => v.category)) : null), [rows, list]);
  const kinds = (list.categories ?? CATEGORIES).filter((c) => (has ? has.has(c) : facets.some((f) => f.category === c))); const category = kinds.includes(p.cat) ? p.cat : null; const sort = SORTS.includes(p.sort) ? p.sort : null; const open = p.open === '1' || p.open === true;
  const [asking, setAsking] = useState(false); const set = (x) => navigation.setParams(x);
  const query = useMemo(() => listQuery(list, { market, category, sort, coords }), [list, market, category, sort, coords]);
  const minute = Math.floor(now.getTime() / 300e3); const filterItems = useMemo(() => (open ? openNowFilter(now) : null), [open, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const near = async () => { if (sort === 'distance') { set({ sort: undefined }); return; } if (coords) { set({ sort: 'distance' }); return; } setAsking(true); try { const c = await request?.(); if (c) set({ sort: 'distance' }); } finally { setAsking(false); } };
  const pad = { paddingHorizontal: isDesktop ? gutter + Math.max(0, (contentW - CONTENT_MAX) / 2) : space.base };
  const header = (
    <View style={styles.head}>
      <View style={[styles.title, pad]}>
        <AppText variant="display" accessibilityRole="header">{t(list.title)}</AppText>
        {list.city ? <View style={{ alignItems: 'flex-start', paddingVertical: space.sm }}><Button full={false} label={t('cities.plan')} onPress={() => navigation.navigate('Architect', { city: list.city.key })} /></View> : null}
        {list.note && !category ? <AppText variant="body" color={colors.textLo}>{t(list.note)}</AppText> : null}
      </View>
      {kinds.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, pad]} accessibilityLabel={t('places.kinds')}>
          <Chip label={t('places.allKinds')} selected={!category} onPress={() => set({ cat: undefined })} />
          {kinds.map((c) => <Chip key={c} label={t(`now.c_${c}`)} selected={category === c} onPress={() => set({ cat: category === c ? undefined : c })} />)}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, pad]} accessibilityLabel={t('places.order')}>
        <Chip label={t('places.open')} selected={open} onPress={() => set({ open: open ? undefined : '1' })} />
        {SORTS.filter((s) => !(list.city && s === 'distance')).map((s) => (s === 'distance' ? <Chip key={s} label={asking ? t('places.locating') : t('places.s_distance')} selected={sort === s && !!coords} onPress={near} /> : <Chip key={s} label={t(`places.s_${s}`)} selected={sort === s} onPress={() => set({ sort: sort === s ? undefined : s })} />))}
      </ScrollView>
      {open ? <AppText variant="meta" color={colors.textLo} style={pad}>{t('srch.openNote')}</AppText> : null}
    </View>
  );
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.bar}><Pressable onPress={() => leave(navigation)} accessibilityRole="button" accessibilityLabel={t('srch.back')} style={styles.back}><Icon name="back" size={24} color={colors.textHi} /></Pressable></View>
      <DiscoveryList query={query} filterItems={filterItems} ListHeaderComponent={header} enableAddToTrip onPressItem={(item) => navigation.navigate('ListingDetail', { item })} emptyText={open ? t('places.noneOpen') : t('srch.noResultsHere')} />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, bar: { paddingHorizontal: space.sm }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  head: { gap: space.md, paddingBottom: space.lg }, title: { gap: 4 }, chips: { gap: space.sm, alignItems: 'center' },
});
