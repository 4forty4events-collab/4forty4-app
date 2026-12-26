import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useMessageRequests, useRespondToMessageRequest } from '../lib/social/tagHooks';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { contextText } from '../lib/social/context';
import { Avatar } from '../components/social/PostCard';
import { TrustBadge } from '../components/safety/TrustBadge';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';
import { useLocale } from '../providers/LocaleProvider';

// Requests from people who are not yet allowed to start a normal conversation.
//
// The point of this screen is that it is NOT the inbox. A request is held here, does not
// ring, and expires into nothing if ignored — so someone can express intent without being
// able to put themselves in front of you.
//
// Each row carries only what is needed to decide: who, what they said, and any shared
// context that is traceable to a real row (a shared outing, the same venue, an existing
// follow). Nothing about their profile is exposed that their privacy settings would not
// already allow — the request grants no extra visibility.
export default function MessageRequestsScreen({ navigation }) {
  const { session } = useSession();
  const { t } = useLocale();
  const { market } = useMarket();
  const userId = session?.user?.id ?? null;
  const { data: requests = [], isLoading, isError, refetch, isRefetching } = useMessageRequests(!!userId);
  const respond = useRespondToMessageRequest();
  const [safetyFor, setSafetyFor] = useState(null);

  const answer = (senderId, accept, name) => {
    respond.mutate({ senderId, accept }, {
      onSuccess: () => {
        // Accepting IS opening the conversation — going straight there is the action the
        // person just chose, rather than making them find it in the DM list afterwards.
        if (accept) navigation.replace('DmThread', { otherUserId: senderId, otherName: name ?? t('dm.chat') });
      },
      onError: (e) => Alert.alert(t('dm.respondFail'), t('pp.tryAgain')),
    });
  };

  const confirmDecline = (item) => {
    Alert.alert(
      t('dm.declineQ'),
      t('dm.declineBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('dm.decline'), style: 'destructive', onPress: () => answer(item.senderId, false, item.name) },
      ],
    );
  };

  const renderItem = ({ item }) => {
    const busy = respond.isPending && respond.variables?.senderId === item.senderId;
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <Avatar url={item.avatarUrl} name={item.name} size={40} />
          <View style={styles.headText}>
            <View style={styles.nameRow}>
              <AppText variant="bodySemi" numberOfLines={1}>{item.name ?? t('pp.explorer')}</AppText>
              <TrustBadge tier={item.trustTier} compact />
            </View>
            {/* Shown only when it is true. No generic "you may know each other". */}
            {item.context ? (
              <AppText variant="caption" color={colors.accent2} numberOfLines={1}>{contextText(item.context, t)}</AppText>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={() => setSafetyFor({ id: item.senderId, name: item.name })}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('dm.safetyA11y')}
          >
            <Icon name="more" size={18} color={colors.textLo} />
          </TouchableOpacity>
        </View>

        <AppText variant="body" color={colors.textHi} style={styles.body}>{item.body}</AppText>

        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.btn, styles.accept]}
            onPress={() => answer(item.senderId, true, item.name)}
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
        <AppText variant="heading">{t('dm.requests')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : isError ? (
        <View style={styles.center}>
          <AppText variant="bodySemi" color={colors.danger}>{t('dm.reqLoadFail')}</AppText>
          <TouchableOpacity accessibilityRole="button" onPress={refetch} style={styles.retry}>
            <AppText variant="bodySemi" color={colors.accent}>{t('err.retry')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(r) => r.senderId}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo}>{t('dm.reqNone')}</AppText>
              <AppText variant="meta" color={colors.textMute} style={styles.emptyHint}>
                {t('dm.reqHint')}
              </AppText>
            </View>
          )}
        />
      )}

      <PersonSafetySheet
        visible={!!safetyFor}
        onClose={() => { setSafetyFor(null); refetch(); }}
        userId={safetyFor?.id ?? null}
        name={safetyFor?.name}
        market={market}
      />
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
  headText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  body: { lineHeight: 21 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line },
  accept: { backgroundColor: colors.accent, borderColor: colors.accent },
});
