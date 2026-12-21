import React, { useRef } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';
import { usePublicTrips } from '../../lib/coordination/hooks';
import { useAutoScroll } from '../discovery/useAutoScroll';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { LtrBox, RtlCell } from '../ui/Direction';

// Discovery shelf of published trip blueprints. Tapping opens a read-only preview
// with a Clone action. Renders nothing until at least one public trip exists.
export function BlueprintShelf({ navigation }) {
  const { gutter } = useLayout();
  const { t } = useLocale();
  const { data: trips = [] } = usePublicTrips({ limit: 12 });
  // Passive glide (pauses on touch); hooks run before the early return.
  const listRef = useRef(null);
  const auto = useAutoScroll(listRef, { itemCount: trips.length });
  if (!trips.length) return null;

  return (
    <View style={styles.wrap}>
      <View style={[styles.headingBlock, { marginHorizontal: gutter }]}>
        <AppText variant="title">{t('coordination.communityBlueprints')}</AppText>
        <AppText variant="label" color={colors.textLo} style={styles.subtitle}>{t('coordination.communityBlueprintsHint')}</AppText>
      </View>
      <LtrBox><ScrollView ref={listRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]} {...auto}>
        {trips.map((tr) => (
          <RtlCell key={tr.id}><TouchableOpacity accessibilityRole="button" style={styles.card} activeOpacity={0.85}
            onPress={() => navigation.navigate('BlueprintPreview', { tripId: tr.id, title: tr.title })}>
            <AppText style={styles.emoji}>🗺️</AppText>
            <AppText variant="bodySemi" numberOfLines={2} style={styles.title}>{tr.title}</AppText>
            <AppText variant="caption" color={colors.accent2} style={styles.meta}>{t('coordination.stops', { n: tr.itemCount })}{tr.market ? ` · ${tr.market}` : ''}</AppText>
          </TouchableOpacity></RtlCell>
        ))}
      </ScrollView></LtrBox>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.sm, marginBottom: 6 },
  headingBlock: { marginHorizontal: space.base, marginBottom: space.sm },
  subtitle: { marginTop: 2 },
  row: { paddingHorizontal: space.md, gap: space.md },
  card: { width: 160, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base, marginHorizontal: 4 },
  emoji: { fontSize: 26, marginBottom: space.sm },
  title: { minHeight: 38 },
  meta: { marginTop: 6 },
});
