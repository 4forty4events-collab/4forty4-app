import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, useLayout, columnsFor } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useCategoryFacets } from '../../lib/discovery/hooks/useCategoryFacets';
import { useLocale } from '../../providers/LocaleProvider';

// The catalogue's index: every kind of place we actually have, and how many. No stock photos
// standing in for places in the city.
export function VibeCollections({ market, onPick }) {
  const { t } = useLocale();
  const { gutter, contentW, isDesktop } = useLayout();
  const { data: facets = [] } = useCategoryFacets(market);
  if (!facets.length) return null;
  const inner = contentW - gutter * 2;
  const cols = columnsFor(inner, isDesktop ? 220 : 150, space.xl, 5);
  const w = Math.floor((inner - space.xl * (cols - 1)) / cols);
  return (
    <View style={[styles.grid, { paddingHorizontal: gutter }]}>
      {facets.map(({ category, count }) => (
        <Pressable key={category} onPress={() => onPick(category)} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, { width: w }, (pressed || hovered) && styles.rowOn]}>
          <View style={[styles.key, { backgroundColor: CATEGORY_COLORS[category] ?? CATEGORY_COLORS.other }]} />
          <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{t(`now.c_${category}`)}</AppText>
          <AppText variant="num" color={colors.textMute}>{count}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowOn: { borderBottomColor: colors.textHi },
  key: { width: 10, height: 10 },
  name: { flex: 1 },
});
