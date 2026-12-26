import React, { useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { Icon } from '../components/ui/Icon';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { CloneProgress } from '../components/coordination/CloneProgress';
import { intlLocale } from '../lib/i18n/intl';
import { errorText } from '../lib/i18n/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useTripItinerary, useCloneTrip } from '../lib/coordination/hooks';
import { AppText, colors, space } from '../lib/theme';
import { Button } from '../components/ui/Button';

function groupByDay(items) {
  const map = new Map();
  items.forEach((it) => { const k = it.dayDate ?? '—'; if (!map.has(k)) map.set(k, []); map.get(k).push(it); });
  return Array.from(map.entries());
}

// Read-only preview of a public trip blueprint + a Clone action that copies its
// itinerary into a fresh personal trip.
export default function BlueprintPreviewScreen({ route, navigation }) {
  const { tripId, title } = route.params ?? {};
  const { session } = useSession();
  const { t, language, isRTL } = useLocale();
  const [cloneDone, setCloneDone] = useState(false);
  const userId = session?.user?.id ?? null;
  const { data: itin, isLoading } = useTripItinerary(tripId);
  const clone = useCloneTrip(userId);
  const isMember = !!userId && (itin?.participants ?? []).some((p) => p.userId === userId);
  const days = useMemo(() => groupByDay(itin?.items ?? []), [itin]);

  const onClone = () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    clone.mutate(tripId, {
      // The sheet's tick appears only now, after the server returned the new outing.
      onSuccess: (trip) => { setCloneDone(true); setTimeout(() => { setCloneDone(false); navigation.replace('TripWorkspace', { tripId: trip.id, title: trip.title, myRole: 'owner', justCreated: true }); }, 500); },
      onError: (e) => Alert.alert(t('bp.cloneErr'), errorText(e, t)),
    });
  };
  const openDetail = (kind, id) => { if (kind && id) navigation.navigate('ListingDetail', { id, kind }); };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ppl.back')}><Icon name="back" size={24} color={colors.textHi} /></TouchableOpacity>
        <AppText variant="heading" numberOfLines={1} style={styles.topTitle}>{t('coordination.blueprint')}</AppText>
        <View style={{ width: 24 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel={t('out.loading')} size="large" color={colors.accent} /></View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.base, paddingBottom: 100 }}>
          <AppText variant="title" style={styles.title}>{title ?? itin?.trip?.title}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.title}>{t('join.copySub')}</AppText>
          {days.length === 0 ? (
            <AppText variant="body" color={colors.textLo}>{t('coordination.noItems')}</AppText>
          ) : days.map(([day, items]) => (
            <View key={day} style={styles.daySection}>
              <AppText variant="heading" color={colors.accent2} style={styles.dayLabel}>{day === '—' ? t('coordination.itinerary') : new Date(`${day}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long' })}</AppText>
              {items.map((it) => (
                <TouchableOpacity key={it.id} style={styles.item} onPress={() => openDetail(it.kind, it.targetId)} disabled={it.kind === 'custom'} activeOpacity={0.7} accessibilityRole={it.kind === 'custom' ? undefined : 'button'}>
                  {it.startTime
                    ? <AppText variant="label" color={colors.accent2} style={styles.time}>{it.startTime.slice(0, 5)}</AppText>
                    : <View style={styles.itemDot} />}
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodySemi" numberOfLines={1}>{it.title ?? it.kind}</AppText>
                    {it.note ? <AppText variant="meta" color={colors.textLo} style={styles.itemNote}>{it.note}</AppText> : null}
                  </View>
                  {it.kind === 'custom' ? null : <AppText style={styles.chevron} color={colors.textMute}>›</AppText>}
                </TouchableOpacity>
              ))}
            </View>
          ))}
        </ScrollView>
      )}

      <View style={styles.footer}>
        {/* The room (chat, people) is private to the outing's members; strangers
            previewing a public day only get the copy action. */}
        {isMember ? <Button label={t('coordination.openRoom')} variant="secondary" onPress={() => navigation.navigate('TripWorkspace', { tripId, title: title ?? itin?.trip?.title })} style={styles.footerBtn} /> : null}
        <Button label={t('coordination.cloneItinerary')} disabled={clone.isPending || !(itin?.items ?? []).length} onPress={onClone} style={styles.footerBtn} />
      </View>
      <CloneProgress visible={clone.isPending || cloneDone} title={title ?? itin?.trip?.title} done={cloneDone} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  back: { fontSize: 26, color: colors.textHi },
  topTitle: { flex: 1, textAlign: 'center' },
  title: { marginBottom: space.base },
  daySection: { marginBottom: space.lg },
  dayLabel: { marginBottom: space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  time: { minWidth: 44, fontVariant: ['tabular-nums'] },
  itemDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  itemNote: { marginTop: 2 },
  chevron: { fontSize: 20 },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', gap: space.sm, padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bgBase },
  footerBtn: { flex: 1 },
});
