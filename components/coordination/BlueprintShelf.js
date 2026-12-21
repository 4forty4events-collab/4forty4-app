import React from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';
import { usePublicTrips } from '../../lib/coordination/hooks';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { LtrBox, RtlCell } from '../ui/Direction';

// Discovery shelf of published trip blueprints. Tapping opens a read-only preview
// with a Clone action. Renders nothing until at least one public trip exists.
export function BlueprintShelf({ navigation }) {
  const { gutter } = useLayout();
  const { t } = useLocale();
  const { data: trips = [] } = usePublicTrips({ limit: 12 });
  if (!trips.length) return null;

  return (
    <View style={styles.wrap}>
      <View style={[styles.headingBlock, { marginHorizontal: gutter }]}>
        <AppText variant="title">{t('coordination.communityBlueprints')}</AppText>
        <AppText variant="label" color={colors.textLo} style={styles.subtitle}>{t('coordination.communityBlueprintsHint')}</AppText>
      </View>
      <LtrBox><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}>
        {trips.map((tr) => (
          <RtlCell key={tr.id}><TouchableOpacity accessibilityRole="button" style={styles.card} activeOpacity={0.85}
            onPress={() => navigation.navigate('BlueprintPreview', { tripId: tr.id, title: tr.title })}>
            <AppText variant="heading" numberOfLines={2} style={styles.title}>{tr.title}</AppText>
            <AppText variant="caption" color={colors.accent2} style={styles.meta}>{t('coordination.stops', { n: tr.itemCount })}</AppText>
          </TouchableOpacity></RtlCell>
        ))}
      </ScrollView></LtrBox>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: space.xxl },
  headingBlock: { marginHorizontal: space.base, marginBottom: space.sm },
  subtitle: { marginTop: 2 },
  row: { paddingHorizontal: space.md, gap: space.md },
  card: { width: 210, borderTopWidth: 3, borderTopColor: colors.accent, paddingTop: space.md, marginHorizontal: 4 },
  title: { minHeight: 46 },
  meta: { marginTop: 6 },
});
