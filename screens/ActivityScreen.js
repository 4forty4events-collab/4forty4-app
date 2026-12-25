import React, { useCallback } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useActivityFeed } from '../lib/social/hooks';
import { AppText, colors, space } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { ActivityRow } from '../components/social/ActivityRow';
import { useLocale } from '../providers/LocaleProvider';

// The friend-activity feed: what the people you follow have been doing — reviews,
// shared collections, new follows. Each row deep-links to the thing it's about.
export default function ActivityScreen({ navigation }) {
  const { t, isRTL } = useLocale();
  const { session } = useSession();
  const {
    data, isLoading, isError, refetch, isRefetching,
    fetchNextPage, hasNextPage, isFetchingNextPage,
  } = useActivityFeed(!!session);

  const rows = (data?.pages ?? []).flatMap((p) => p.rows);

  const onEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const openTarget = (a) => {
    if (a.verb === 'followed' && a.subject_id) navigation.navigate('PublicProfile', { userId: a.subject_id });
    else if (a.verb === 'shared_collection' && a.collection_id) navigation.navigate('PublicCollection', { collection: { id: a.collection_id, name: a.target_title, emoji: null } });
    else if (a.venue_id) navigation.navigate('ListingDetail', { id: a.venue_id, kind: 'venue' });
    else if (a.event_id) navigation.navigate('ListingDetail', { id: a.event_id, kind: 'event' });
  };

  if (!session) {
    return (
      <SafeAreaView style={[styles.container, styles.center]} edges={['top', 'left', 'right']}>
        <AppText variant="title" style={styles.centerText}>{t('feed.actSignT')}</AppText>
        <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('feed.e1l')}</AppText>
        <Button label={t('feed.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('feed.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('feed.actTitle')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      <FlatList
        data={rows}
        keyExtractor={(a) => a.id}
        contentContainerStyle={styles.list}
        onEndReached={onEnd}
        onEndReachedThreshold={0.5}
        refreshing={isRefetching}
        onRefresh={refetch}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.center}><ActivityIndicator accessibilityLabel={t('err.loading')} size="large" color={colors.accent} /></View>
          ) : isError ? (
            <View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('err.network')}</AppText><Button label={t('sv.retry')} variant="secondary" full={false} onPress={() => refetch()} /></View>
          ) : (
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('feed.e2l')}</AppText>
            </View>
          )
        }
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator accessibilityLabel={t('err.loading')} style={{ paddingVertical: space.lg }} color={colors.textLo} /> : null}
        renderItem={({ item: a }) => <ActivityRow activity={a} onOpen={openTarget} onOpenActor={(id) => navigation.navigate('PublicProfile', { userId: id })} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.base, paddingTop: space.huge },
  centerText: { textAlign: 'center' },
  list: { paddingVertical: space.base, gap: space.sm, flexGrow: 1 },
});
