import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Linking, Platform } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';
import { useEssentials } from '../../lib/essentials';
import { formatDistance, walkMinutes } from '../../lib/geo';

// "Around here": transport, pharmacy, cash, parking and other practical things within a
// short walk of the place, from OpenStreetMap. Loaded only when opened, so the place page
// costs nothing extra. States are honest: loading, unavailable, or nothing mapped nearby.
const ICON = { transit: 'bus', pharmacy: 'plus', cash: 'wallet', parking: 'car', groceries: 'bag', fuel: 'car', toilets: 'info', health: 'shield' };

export function PlaceEssentials({ place }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const { data, isLoading, isFetching, refetch } = useEssentials(place, open);
  if (typeof place?.lat !== 'number' || typeof place?.lng !== 'number') return null;
  const go = (x) => Linking.openURL(Platform.OS === 'ios' ? `maps:?daddr=${x.lat},${x.lng}&dirflg=w` : `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}&travelmode=walking`).catch(() => {});

  return (
    <View style={styles.wrap}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" aria-expanded={open} style={styles.head}>
        <Icon name="compass" size={20} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <AppText variant="heading">{t('ess.title')}</AppText>
          <AppText variant="meta" color={colors.textLo}>{t('ess.sub')}</AppText>
        </View>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={20} color={colors.textLo} />
      </Pressable>
      {open ? (
        isLoading ? <AppText variant="meta" color={colors.textLo} role="status">{t('ess.loading')}</AppText>
        : data?.status === 'unavailable' ? (
          <View style={styles.retry}>
            <AppText variant="meta" color={colors.textLo} role="status" style={{ flex: 1 }}>{isFetching ? t('ess.loading') : t('ess.unavailable')}</AppText>
            {!isFetching ? <Pressable onPress={() => refetch()} accessibilityRole="button" style={styles.retryBtn}><AppText variant="label" color={colors.accent}>{t('ess.retry')}</AppText></Pressable> : null}
          </View>
        )
        : !data?.items?.length ? <AppText variant="meta" color={colors.textLo}>{t('ess.none')}</AppText>
        : (
          <View>
            {data.items.map((x) => {
              const w = walkMinutes(x.m);
              return (
                <Pressable key={x.id} onPress={() => go(x)} accessibilityRole="link" style={styles.row}
                  accessibilityLabel={`${t(`ess.k_${x.kind}`)} ${x.name ?? ''} ${formatDistance(x.m)}`}>
                  <Icon name={ICON[x.kind]} size={18} color={colors.accent2} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="bodyMed" numberOfLines={1}>{x.name ?? x.brand ?? t(`ess.k_${x.kind}`)}</AppText>
                    <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
                      {[x.name || x.brand ? t(`ess.k_${x.kind}`) : null, x.hours].filter(Boolean).join(' · ') || t('ess.unnamed')}
                    </AppText>
                  </View>
                  <AppText variant="meta" color={colors.textLo}>{w ? t('ess.walk', { n: w }) : formatDistance(x.m)}</AppText>
                </Pressable>
              );
            })}
            <AppText variant="caption" color={colors.textMute} style={{ marginTop: space.xs }}>{t('ess.source')}</AppText>
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, paddingVertical: space.sm, marginTop: space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  retry: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  retryBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
});
