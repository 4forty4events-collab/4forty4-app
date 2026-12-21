import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { formatPrice } from './catalog';
import { usePromotedMerch } from '../../lib/merch/hooks';

// Discover's one line about the shop, for a product an admin marked as promoted. Nothing
// marked, nothing shown.
export function MerchPromoCard({ market, onPress }) {
  const { t } = useLocale();
  const { gutter } = useLayout();
  const { data: promoted } = usePromotedMerch();
  const p = promoted?.[0];
  if (!p) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, { marginHorizontal: gutter }, pressed && { opacity: 0.8 }]}>
      <CoverImage uri={p.image} style={styles.img} fallbackColor={colors.forest} />
      <View style={styles.words}>
        <AppText variant="label" color={colors.textLo}>{t('shop.official')}</AppText>
        <AppText variant="heading" numberOfLines={2}>{p.name}</AppText>
        <AppText variant="label">{formatPrice(p.price, market)}</AppText>
      </View>
      <Icon name="forward" size={20} color={colors.textLo} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.base, paddingVertical: space.base, marginBottom: space.xxl, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  img: { width: 72, height: 72, borderRadius: radius.sm },
  words: { flex: 1, minWidth: 0 },
});
