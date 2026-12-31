import React, { useMemo } from 'react';
import { ScrollView, View, Pressable, StyleSheet } from 'react-native';
import { useCityRows } from '../../lib/places/useCityRows';
import { cityFaces } from '../../lib/places/cities';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { CoverImage } from '../ui/CoverImage';
import { useLocale } from '../../providers/LocaleProvider';

// Other cities worth a day. A city appears once it holds enough described places and a real photo
// of one of them; the photo's place is named under it.
export function CityShelf({ market, onPick }) {
  const { t } = useLocale(); const { gutter, isDesktop } = useLayout();
  const { data: rows } = useCityRows(market); const cities = useMemo(() => cityFaces(rows ?? []), [rows]);
  if (!cities.length) return null;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ paddingHorizontal: gutter, gap: 2 }}>
        <AppText variant="title" accessibilityRole="header">{t('cities.title')}</AppText>
        <AppText variant="body" color={colors.textLo}>{t('cities.lead')}</AppText>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: space.md }}>
        {cities.map((c) => (
          <Pressable key={c.key} onPress={() => onPick(c.key)} accessibilityRole="button" accessibilityLabel={`${t(`city.${c.key}`)}, ${c.face.name}`} style={({ pressed, hovered }) => [{ width: isDesktop ? 300 : 230 }, (pressed || hovered) && { opacity: 0.85 }]}>
            <CoverImage uri={c.face.cover_image_url} style={styles.img} fallbackColor={colors.bgElevated2} />
            <AppText variant="heading" style={{ paddingTop: 8 }}>{t(`city.${c.key}`)}</AppText>
            <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{c.face.name}</AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
const styles = StyleSheet.create({ img: { width: '100%', aspectRatio: 1.35, borderRadius: radius.sm } });
