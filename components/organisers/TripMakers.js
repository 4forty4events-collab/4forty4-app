import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { listOrganisers } from '../../lib/organisers/organisersRepository';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';

// Who runs trips around the country, and where to: read from their own sites, never guessed.
// Nobody known yet: the section isn't there.
export function TripMakers({ market, onOpen, onSeeAll }) {
  const { t } = useLocale(); const { gutter, isDesktop } = useLayout();
  const { data } = useQuery({ queryKey: ['organisers', market, 'trips', 'home'], queryFn: () => listOrganisers({ market, group: 'trips' }), enabled: !!market, staleTime: 30 * 60e3, retry: false });
  const rows = (data?.rows ?? []).slice().sort((a, b) => b.tripsTo.length - a.tripsTo.length).slice(0, isDesktop ? 6 : 4);
  if (!rows.length) return null;
  return (
    <View style={{ paddingHorizontal: gutter, marginBottom: space.xl }}>
      <View style={styles.head}>
        <AppText variant="title" accessibilityRole="header" style={styles.title}>{t('home.trips')}</AppText>
        <Pressable onPress={onSeeAll} accessibilityRole="button" style={styles.all}><AppText variant="label" color={colors.accent2}>{t('home.tripsAll')}</AppText></Pressable>
      </View>
      <View style={isDesktop && styles.grid}>
        {rows.map((o) => (
          <Pressable key={o.id} onPress={() => onOpen(o)} accessibilityRole="link" style={({ hovered, pressed }) => [styles.row, isDesktop && styles.cell, (hovered || pressed) && styles.on]}>
            <View style={styles.text}>
              <AppText variant="bodySemi" numberOfLines={2}>{o.tripsTo.join(', ')}</AppText>
              <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{o.name}</AppText>
            </View>
            <Icon name="forward" size={18} color={colors.textMute} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.base }, title: { flex: 1 }, all: { minHeight: 44, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl }, cell: { width: '47%', flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, on: { backgroundColor: colors.bgElevated }, text: { flex: 1, minWidth: 0, gap: 2 },
});
