import React, { useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { GROUPS, PAGE, listOrganisers } from '../lib/organisers/organisersRepository';
import { AppText, colors, radius, space, useLayout } from '../lib/theme';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';

// Who organises trips and events. Not places: an agency's office is nowhere to spend a day.
export default function OrganisersScreen({ navigation, route }) {
  const { market } = useMarket(); const { t, isRTL } = useLocale(); const { gutter } = useLayout();
  const [group, setGroup] = useState(GROUPS[route?.params?.group] !== undefined ? route.params.group : 'all'); const [raw, setRaw] = useState(''); const [text, setText] = useState('');
  useEffect(() => { const id = setTimeout(() => setText(raw.trim()), 250); return () => clearTimeout(id); }, [raw]);
  const q = useInfiniteQuery({
    queryKey: ['organisers', market, group, text], enabled: !!market, placeholderData: keepPreviousData, initialPageParam: 0,
    queryFn: ({ pageParam }) => listOrganisers({ market, group, text, page: pageParam }),
    getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length : undefined),
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? []; const total = q.data?.pages[0]?.total ?? 0;
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('org.title')} onBack={() => leave(navigation, 'DailyPulse')} />
      <FlatList data={rows} keyExtractor={(o) => o.id} contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled"
        onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()} onEndReachedThreshold={0.6}
        ListHeaderComponent={(
          <View style={styles.head}>
            <AppText variant="body" color={colors.textLo} style={styles.lead}>{t('org.lead')}</AppText>
            <TextInput value={raw} onChangeText={setRaw} placeholder={t('org.search')} accessibilityLabel={t('org.search')} placeholderTextColor={colors.textMute} autoCorrect={false} returnKeyType="search" style={[styles.input, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: gutter }}>
              {Object.keys(GROUPS).map((g) => <Chip key={g} label={t(`org.k_${g}`)} selected={group === g} onPress={() => setGroup(g)} />)}
            </ScrollView>
            {q.data ? <AppText variant="meta" color={colors.textLo}>{t('org.count', { n: total })}</AppText> : null}
          </View>
        )}
        renderItem={({ item: o }) => (
          <Pressable onPress={() => navigation.navigate('Organiser', { organiserId: o.id })} accessibilityRole="link" style={({ hovered, pressed }) => [styles.row, (hovered || pressed) && styles.on]}>
            <View style={styles.text}>
              <AppText variant="bodySemi" numberOfLines={1}>{o.name}</AppText>
              <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{[t(`org.one_${o.kind}`), o.city].filter(Boolean).join(' · ')}</AppText>
              {o.tripsTo.length ? <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{t('org.tripsTo', { places: o.tripsTo.join(', ') })}</AppText> : null}
            </View>
            <Icon name="forward" size={18} color={colors.textMute} />
          </Pressable>
        )}
        ListEmptyComponent={q.isPending ? <Spinner color={colors.accent} style={styles.gap} /> : (
          <View style={[styles.gap, { gap: space.sm, alignItems: 'flex-start' }]}>
            <AppText variant="heading">{t(q.isError ? 'ev.errTitle' : 'org.none')}</AppText><AppText variant="body" color={colors.textLo}>{t(q.isError ? 'ev.errBody' : 'org.noneB')}</AppText>
            {q.isError ? <Button full={false} label={t('voice.retry')} onPress={() => q.refetch()} /> : null}
          </View>
        )}
        ListFooterComponent={q.isFetchingNextPage ? <Spinner color={colors.accent} style={styles.gap} /> : null}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, list: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingBottom: space.huge * 2 },
  head: { gap: space.md, paddingBottom: space.md }, lead: { maxWidth: 620 }, gap: { marginTop: space.xl },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space.base, fontSize: 16, color: colors.textHi, backgroundColor: colors.bgBase },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, on: { backgroundColor: colors.bgElevated }, text: { flex: 1, minWidth: 0, gap: 2 },
});
