// The "best for…" lists, one card each: what it is for, how many places qualify, and one of them.
import React from 'react';
import { ScrollView, View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useLocale } from '../../providers/LocaleProvider';

export function TopPicks({ cards, onOpen }) {
  const { t } = useLocale(); const { gutter, isDesktop } = useLayout(); if (!cards?.length) return null;
  return (
    <View style={{ gap: space.md, marginBottom: space.xxl }}>
      <View style={{ paddingHorizontal: gutter, gap: 2 }}>
        <AppText variant="title" accessibilityRole="header">{t('xp.picks')}</AppText>
        <AppText variant="meta" color={colors.textLo}>{t('xp.picksB')}</AppText>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md }}>
        {cards.map((c) => (
          <Pressable key={c.key} onPress={() => onOpen(c.key)} accessibilityRole="button" style={({ pressed, hovered }) => [{ width: isDesktop ? 280 : 220 }, (pressed || hovered) && { opacity: 0.85 }]}>
            <CoverImage uri={c.face.item.imageUrl} style={styles.img} fallbackColor={CATEGORY_COLORS[c.face.item.category] ?? CATEGORY_COLORS.other} />
            <AppText variant="heading" numberOfLines={2} style={{ paddingTop: 8 }}>{t(`xp.p_${c.key}`)}</AppText>
            <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{t('xp.pickMore', { name: c.face.item.title, n: c.n - 1 })}</AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({ img: { width: '100%', aspectRatio: 1.35, borderRadius: radius.sm } });
