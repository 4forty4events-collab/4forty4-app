import React from 'react';
import { View, FlatList, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../providers/SessionProvider';
import { useLocale } from '../providers/LocaleProvider';
import { fetchHistory } from '../lib/calls/callsRepository';
import { duration, outcome } from '../lib/calls/format';
import { CallButtons } from '../components/calls/CallButtons';
import { Avatar, timeAgo } from '../components/social/PostCard';
import { AppText, colors, space, TAP } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';

// Your calls: who, when, what happened, for how long. Tapping a row opens the conversation.
export default function CallHistoryScreen({ navigation }) {
  const { t } = useLocale(); const { session } = useSession(); const meId = session?.user?.id ?? null;
  const { data = [], isLoading, isError, refetch, isRefetching } = useQuery({ queryKey: ['callHistory', meId], queryFn: () => fetchHistory(meId), enabled: !!meId });
  const open = (c) => (c.kind === 'direct' ? navigation.navigate('DmThread', { otherUserId: c.otherId, otherName: c.title }) : c.kind === 'group' ? navigation.navigate('GroupThread', { groupId: c.groupId, name: c.title }) : navigation.navigate('TripWorkspace', { tripId: c.tripId }));
  const row = ({ item: c }) => {
    const o = outcome(c); const missed = o.key === 'missed';
    return (
      <View style={styles.row}>
        <Pressable onPress={() => open(c)} accessibilityRole="button" style={styles.main}>
          <Avatar url={c.avatarUrl} name={c.title ?? ''} size={44} />
          <View style={styles.text}>
            <AppText variant="bodySemi" color={missed ? colors.danger : colors.textHi} numberOfLines={1}>{c.title ?? t('call.someone')}</AppText>
            <View style={styles.line}><Icon name={c.video ? 'video' : 'phone'} size={14} color={colors.textLo} /><AppText variant="meta" color={colors.textLo} numberOfLines={1}>{t(`call.o_${o.key}`)}{o.secs ? ` · ${duration(o.secs)}` : ''} · {timeAgo(c.startedAt, t)}</AppText></View>
          </View>
        </Pressable>
        <CallButtons kind={c.kind} target={c.kind === 'direct' ? c.otherId : c.kind === 'group' ? c.groupId : c.tripId} title={c.title} />
      </View>
    );
  };
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <View style={styles.head}>
        <Pressable style={TAP} onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Conversations'))} accessibilityRole="button" accessibilityLabel={t('ppl.back')}><Icon name="back" size={22} color={colors.textHi} /></Pressable>
        <AppText variant="heading" accessibilityRole="header">{t('call.history')}</AppText><View style={TAP} />
      </View>
      {isLoading ? <Spinner /> : isError ? <View style={styles.empty}><AppText variant="body" color={colors.textLo}>{t('err.network')}</AppText><Button label={t('voice.retry')} full={false} variant="secondary" onPress={() => refetch()} /></View> : (
        <FlatList data={data} keyExtractor={(c) => c.id} renderItem={row} onRefresh={refetch} refreshing={isRefetching} contentContainerStyle={styles.list}
          ListEmptyComponent={<View style={styles.empty}><AppText variant="body" color={colors.textLo}>{t('call.noHistory')}</AppText></View>} />
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgBase }, list: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: space.xxl },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', paddingEnd: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }, main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, paddingStart: space.base },
  text: { flex: 1, minWidth: 0 }, line: { flexDirection: 'row', gap: 5, alignItems: 'center' }, empty: { padding: space.xl, alignItems: 'center', gap: space.md },
});
