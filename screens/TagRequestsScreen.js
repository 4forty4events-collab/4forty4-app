import React from 'react';
import { leave } from '../lib/leave';
import { View, Image, FlatList, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { usePendingTags, useRespondToTag } from '../lib/social/tagHooks';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';
import { useLocale } from '../providers/LocaleProvider';

// The recipient's side: tags offered to you, and nothing else.
//
// This screen is the reason tagging is opt-in rather than opt-out. Somebody has attached
// your name to their photo and caption; until you answer, that association exists only
// between the two of you. Accepting publishes it, declining ends it permanently — the
// author cannot re-offer a tag you have refused.
//
// The post's own content is shown, not just the author's name: you cannot meaningfully
// consent to appearing in something you have not seen.
export default function TagRequestsScreen({ navigation }) {
  const { session } = useSession();
  const { t } = useLocale();
  const userId = session?.user?.id ?? null;
  const { data: pending = [], isLoading, isError, refetch, isRefetching } = usePendingTags(!!userId);
  const respond = useRespondToTag();

  const answer = (postId, accept) => {
    respond.mutate({ postId, accept }, {
      onError: (e) => Alert.alert(t('dm.respondFail'), t('pp.tryAgain')),
    });
  };

  const confirmDecline = (item) => {
    const msg = t('dm.tagDeclineBody');
    Alert.alert(t('dm.tagDeclineQ'), msg, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('dm.decline'), style: 'destructive', onPress: () => answer(item.postId, false) },
    ]);
  };

  const renderItem = ({ item }) => {
    const busy = respond.isPending && respond.variables?.postId === item.postId;
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <Avatar url={item.authorAvatar} name={item.authorName} size={36} />
          <View style={styles.headText}>
            <AppText variant="bodySemi" numberOfLines={1}>{item.authorName ?? t('pp.explorer')}</AppText>
            <AppText variant="caption" color={colors.textMute}>{t('dm.tagged')}</AppText>
          </View>
        </View>

        {/* You cannot consent to something you have not seen. */}
        {item.photoUrls.length > 0 ? (
          <Image source={{ uri: item.photoUrls[0] }} style={styles.photo} />
        ) : null}
        {item.body ? (
          <AppText variant="body" color={colors.textLo} numberOfLines={3} style={styles.body}>{item.body}</AppText>
        ) : null}
        {item.placeLabel ? (
          <View style={styles.placeRow}>
            <Icon name="pin" size={13} color={colors.accent2} />
            <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{item.placeLabel}</AppText>
          </View>
        ) : null}

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.btn, styles.accept]}
            onPress={() => answer(item.postId, true)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('dm.accept')}
          >
            {busy ? <Spinner size="small" color={colors.onAccent} />
                  : <AppText variant="bodySemi" color={colors.onAccent}>{t('dm.accept')}</AppText>}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => confirmDecline(item)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('dm.decline')}
          >
            <AppText variant="bodySemi" color={colors.textLo}>{t('dm.decline')}</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ppl.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('dm.tagReq')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : isError ? (
        // Distinct from empty: telling someone they have no requests when the query failed
        // could hide a request they need to answer.
        <View style={styles.center}>
          <AppText variant="bodySemi" color={colors.danger}>{t('dm.tagLoadFail')}</AppText>
          <TouchableOpacity accessibilityRole="button" onPress={refetch} style={styles.retry}>
            <AppText variant="bodySemi" color={colors.accent}>{t('err.retry')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={pending}
          keyExtractor={(p) => p.postId}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo}>{t('dm.tagNone')}</AppText>
              <AppText variant="meta" color={colors.textMute} style={styles.emptyHint}>
                {t('dm.tagHint')}
              </AppText>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: space.xxl, paddingHorizontal: space.xl },
  emptyHint: { textAlign: 'center', marginTop: space.sm, lineHeight: 18 },
  retry: { marginTop: space.lg, paddingVertical: space.sm, paddingHorizontal: space.base },
  list: { padding: space.base, gap: space.md, flexGrow: 1 },
  card: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headText: { flex: 1, gap: 1 },
  photo: { width: '100%', height: 180, borderRadius: radius.md, backgroundColor: colors.bgBase },
  body: { lineHeight: 20 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line },
  accept: { backgroundColor: colors.accent, borderColor: colors.accent },
});
