import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout, columnsFor } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useCategoryFacets } from '../../lib/discovery/hooks/useCategoryFacets';
import { useExperiencePool } from '../../lib/experience/hooks';
import { qualityScore } from '../../lib/architect/select';
import { useLocale } from '../../providers/LocaleProvider';
import { CoverImage } from '../ui/CoverImage';

// The catalogue's index: every kind of place we have, how many, and one of them in a photo. The
// photo is a real place of that kind in this city and its name is written under it, never a stock
// picture; a kind with no photo keeps its colour. Nothing extra is loaded to choose it.
export function VibeCollections({ market, onPick, used }) {
  const { t } = useLocale();
  const { gutter, contentW, isDesktop } = useLayout();
  const { data: facets = [] } = useCategoryFacets(market);
  const { data: known } = useExperiencePool(market);
  const faces = useMemo(() => { const m = {}; for (const p of known ?? []) { if (!p.imageUrl || used?.has(p.id)) continue; const s = qualityScore(p); if (!m[p.category] || m[p.category].s < s) m[p.category] = { s, p }; } return m; }, [known, used]);
  if (!facets.length) return null;
  const inner = contentW - gutter * 2;
  const cols = columnsFor(inner, isDesktop ? 220 : 150, space.md, 6);
  const w = Math.floor((inner - space.md * (cols - 1)) / cols);
  return (
    <View style={[styles.grid, { paddingHorizontal: gutter }]}>
      {facets.map(({ category, count }) => {
        const face = faces[category]?.p; const tint = CATEGORY_COLORS[category] ?? CATEGORY_COLORS.other;
        return (
          <Pressable key={category} onPress={() => onPick(category)} accessibilityRole="button" accessibilityLabel={`${t(`now.c_${category}`)}, ${t('srch.areaPlaces', { n: count })}`} style={({ pressed, hovered }) => [{ width: w }, (pressed || hovered) && { opacity: 0.85 }]}>
            {face ? <CoverImage uri={face.imageUrl} style={styles.img} fallbackColor={tint} /> : <View style={[styles.img, { backgroundColor: colors.bgElevated2, borderBottomWidth: 6, borderBottomColor: tint }]} />}
            <View style={styles.words}>
              <AppText variant="bodySemi" numberOfLines={1} style={{ flex: 1 }}>{t(`now.c_${category}`)}</AppText>
              <AppText variant="num" color={colors.textLo}>{count}</AppText>
            </View>
            {face ? <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{face.title}</AppText> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.lg },
  img: { width: '100%', aspectRatio: 1.5, borderRadius: radius.sm },
  words: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, paddingTop: 8 },
});
