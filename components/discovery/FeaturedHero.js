import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useDiscovery } from '../../lib/discovery/hooks/useDiscovery';
import { hasCoverImage } from '../../lib/feed';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// Discover's front page: one place given real room, then four more as a list. Events happening
// today come first; without any, places visitors rate highly. It holds still.
function Rating({ item }) {
  if (item.rating == null) return null;
  return (
    <View style={styles.rating}>
      <Icon name="star" size={14} fill color={colors.star} strokeWidth={1.2} />
      <AppText variant="label">{Number(item.rating).toFixed(1)}</AppText>
      {item.reviewCount ? <AppText variant="label" color={colors.textMute}>{`(${item.reviewCount})`}</AppText> : null}
    </View>
  );
}

export function FeaturedHero({ query, fallbackQuery, onPressItem, wide }) {
  const { t } = useLocale();
  const primary = useDiscovery(query, { staleTime: 120_000 });
  const useFallback = !!fallbackQuery && !primary.isLoading && (primary.items?.length ?? 0) === 0;
  const fallback = useDiscovery(fallbackQuery ?? query, { enabled: useFallback, staleTime: 120_000 });
  const source = useFallback ? fallback.items : primary.items;
  const [lead, ...rest] = useMemo(() => (source ?? []).filter(hasCoverImage).slice(0, 5), [source]);

  if (!lead) {
    return primary.isLoading || fallback.isLoading ? <View style={[styles.leadImg, wide && styles.leadImgWide, styles.blank]} /> : null;
  }
  const line = (it) => [it.category ? t(`now.c_${it.category}`) : null, it.city || it.venueName].filter(Boolean).join(' · ');
  return (
    <View>
      <View style={[styles.head, !wide && styles.inset]}>
        <AppText variant="title" accessibilityRole="header">{t(useFallback ? 'home.lead' : 'ev.today')}</AppText>
        {useFallback && lead.rating != null ? <AppText variant="label" color={colors.textLo}>{t('home.leadB')}</AppText> : null}
      </View>
      <View style={wide ? styles.wide : null}>
      <Pressable onPress={() => onPressItem?.(lead)} accessibilityRole="button" style={({ pressed }) => [wide && styles.leadCol, pressed && styles.pressed]}>
        <CoverImage uri={lead.imageUrl || lead.imageUrls?.[0]} variant="w1600" style={[styles.leadImg, wide && styles.leadImgWide]} fallbackColor={CATEGORY_COLORS[lead.category] ?? CATEGORY_COLORS.other} />
        <View style={[styles.leadWords, !wide && styles.inset]}>
          <AppText variant="display" numberOfLines={2}>{lead.title}</AppText>
          <View style={styles.leadFacts}>
            <AppText variant="body" color={colors.textLo}>{line(lead)}</AppText>
            <Rating item={lead} />
          </View>
        </View>
      </Pressable>
      <View style={[wide ? styles.listCol : styles.inset]}>
        {rest.map((it) => (
          <Pressable key={`${it.kind}-${it.id}`} onPress={() => onPressItem?.(it)} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, hovered && styles.rowOn, pressed && styles.pressed]}>
            <CoverImage uri={it.imageUrl || it.imageUrls?.[0]} style={styles.thumb} fallbackColor={CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other} />
            <View style={styles.rowWords}>
              <AppText variant="heading" numberOfLines={2}>{it.title}</AppText>
              <AppText variant="label" color={colors.textLo} numberOfLines={1}>{line(it)}</AppText>
              <Rating item={it} />
            </View>
          </Pressable>
        ))}
      </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { marginBottom: space.md },
  wide: { flexDirection: 'row', gap: space.xxl },
  leadCol: { flex: 1.6 },
  listCol: { flex: 1 },
  inset: { paddingHorizontal: space.base },
  pressed: { opacity: 0.8 },
  leadImg: { width: '100%', height: 280, backgroundColor: colors.bgElevated2 },
  leadImgWide: { height: 400, borderRadius: radius.sm },
  blank: { marginBottom: space.xl },
  leadWords: { paddingTop: space.base, paddingBottom: space.sm, gap: space.xs },
  leadFacts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', gap: space.base, alignItems: 'center', paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  rowOn: { borderTopColor: colors.textHi },
  rowWords: { flex: 1, minWidth: 0, gap: 1 },
  thumb: { width: 96, height: 84, borderRadius: radius.sm },
});
