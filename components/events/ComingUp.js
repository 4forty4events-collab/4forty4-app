import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchProgramme } from '../../lib/events/eventsRepository';
import { comingUp } from '../../lib/events/comingUp';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { EventRow } from './EventRow';

// Discover's events: a short programme set by date, not photo cards, since most organisers'
// pages give no picture we may use. Nothing dated ahead: the section isn't there.
export function ComingUp({ market, onPressEvent, onSeeAll }) {
  const { t } = useLocale(); const { gutter, isDesktop } = useLayout();
  const { data } = useQuery({ queryKey: ['comingUp', market], queryFn: () => fetchProgramme(market), enabled: !!market, staleTime: 5 * 60e3 });
  const rows = useMemo(() => comingUp(data ?? [], { home: market === 'ZW' ? 'Harare' : 'Algiers', limit: isDesktop ? 6 : 4 }), [data, market, isDesktop]);
  if (!rows.length) return null;
  return (
    <View style={{ paddingHorizontal: gutter }}>
      <View style={styles.head}>
        <AppText variant="title" accessibilityRole="header" style={styles.title}>{t('home.comingUp')}</AppText>
        <Pressable onPress={onSeeAll} accessibilityRole="button" accessibilityLabel={t('home.comingUpAll', { n: data.length })} style={styles.all}><AppText variant="label" color={colors.accent2}>{t('home.comingUpAll', { n: data.length })}</AppText></Pressable>
      </View>
      <View style={isDesktop && styles.grid}>{rows.map((e) => <View key={e.id} style={isDesktop && styles.cell}><EventRow event={e} onPress={onPressEvent} /></View>)}</View>
    </View>
  );
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.base },
  title: { flex: 1 }, all: { minHeight: 44, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl }, cell: { width: '47%', flexGrow: 1 },
});
