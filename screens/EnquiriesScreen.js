import React from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { useLocale } from '../providers/LocaleProvider';
import { useSession } from '../providers/SessionProvider';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Icon } from '../components/ui/Icon';
import { useEnquiries, useSetEnquiryStatus, enquiriesStoredOnDevice } from '../lib/enquiries';
import { intlLocale } from '../lib/i18n/intl';

// Your enquiries: every booking introduction you started from Purday, newest first.
// The status is yours to record (what the business answered); nothing here is
// "booked" unless you marked that the business confirmed it.
const NEXT = ['awaiting', 'confirmed', 'declined', 'cancelled'];

export default function EnquiriesScreen({ navigation }) {
  const { t } = useLocale();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const { data = [], isLoading } = useEnquiries(userId);
  const setStatus = useSetEnquiryStatus(userId);
  const { isDesktop, gutter } = useLayout();
  const frame = isDesktop ? { paddingHorizontal: gutter, width: '100%', maxWidth: 760 + gutter * 2, alignSelf: 'center' } : null;

  const row = ({ item: e }) => (
    <View style={styles.row}>
      <Pressable onPress={() => e.venueId && navigation.navigate('ListingDetail', { kind: 'venue', id: e.venueId })} accessibilityRole="link" style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="heading" numberOfLines={1}>{e.venueName}</AppText>
          <AppText variant="meta" color={colors.textLo}>
            {t(`enq.kind_${e.kind}`)} · {t(`enq.via_${e.channel}`)} · {new Date(e.createdAt).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' })}
          </AppText>
        </View>
        <View style={[styles.status, e.status === 'confirmed' && styles.statusOk]}>
          <AppText variant="caption" color={e.status === 'confirmed' ? colors.onMark : colors.textLo}>{t(`enq.st_${e.status}`)}</AppText>
        </View>
      </Pressable>
      <AppText variant="meta" color={colors.textLo} numberOfLines={3}>{e.message}</AppText>
      <View style={styles.actions} role="group" aria-label={t('enq.markAs')}>
        <AppText variant="caption" color={colors.textMute}>{t('enq.markAs')}</AppText>
        {NEXT.filter((s) => s !== e.status).map((s) => (
          <Pressable key={s} onPress={() => setStatus.mutate({ id: e.id, status: s })} accessibilityRole="button" style={styles.mark} hitSlop={4}>
            <AppText variant="label" color={colors.accent2}>{t(`enq.st_${s}`)}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('enq.history')} onBack={() => leave(navigation)} />
      <FlatList
        data={data}
        keyExtractor={(e) => e.id}
        renderItem={row}
        contentContainerStyle={[styles.list, frame]}
        ListHeaderComponent={data.length ? (
          <AppText variant="meta" color={colors.textLo} style={styles.lead}>
            {t('enq.historyLead')}{enquiriesStoredOnDevice() ? ` ${t('enq.onDevice')}` : ''}
          </AppText>
        ) : null}
        ListEmptyComponent={isLoading ? null : (
          <View style={styles.empty}>
            <Icon name="comment" size={36} color={colors.accent} />
            <AppText variant="title" style={{ textAlign: 'center' }}>{t('enq.emptyT')}</AppText>
            <AppText variant="body" color={colors.textLo} style={{ textAlign: 'center' }}>{t('enq.emptyB')}</AppText>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  list: { paddingHorizontal: space.base, paddingBottom: space.huge },
  lead: { marginBottom: space.sm },
  row: { paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line, gap: space.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  status: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  statusOk: { backgroundColor: colors.mark, borderColor: colors.mark },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md, marginTop: 2 },
  mark: { minHeight: 36, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: space.sm, paddingTop: space.huge, paddingHorizontal: space.xl },
});
