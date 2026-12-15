import React, { useMemo, useState } from 'react';
import { View, FlatList, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useConversations } from '../lib/social/hooks';
import { useMessageRequestCount } from '../lib/social/tagHooks';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, useLayout } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import DmThreadScreen from './DmThreadScreen';

// Compact relative time: 2m, 1h, 3d, else a short date.
function ago(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

// The user's 1:1 DM conversations — reached from the Feed chat icon. Tapping a row
// opens the thread. (Story replies create these; there's no separate inbox concept.)
export default function ConversationsScreen({ navigation }) {
  // Desktop is master-detail: the inbox stays put and the thread opens beside it.
  const { isDesktop } = useLayout();
  const [active, setActive] = useState(null); // { otherUserId, otherName }
  const { session } = useSession();
  const meId = session?.user?.id ?? null;
  const insets = useSafeAreaInsets();
  const { data: conversations = [], isLoading, refetch, isRefetching } = useConversations(meId);
  // Backed by the same server function the requests list is, so the badge cannot
  // disagree with what the screen actually shows.
  const { data: requestCount = 0 } = useMessageRequestCount(!!meId);

  const open = (c) => {
    const params = { otherUserId: c.otherId, otherName: c.name ?? 'Chat' };
    if (isDesktop) setActive(params); else navigation.navigate('DmThread', params);
  };
  // The embedded thread's "back"/blocked exits close the pane instead of popping the stack.
  const paneNav = useMemo(() => ({ ...navigation, goBack: () => setActive(null), canGoBack: () => false }), [navigation]);

  const renderItem = ({ item: c }) => (
    <TouchableOpacity
      style={[styles.row, isDesktop && active?.otherUserId === c.otherId && styles.rowActive]}
      onPress={() => open(c)}
      activeOpacity={0.7}
      accessibilityRole="button"
      aria-pressed={isDesktop && active?.otherUserId === c.otherId}
      accessibilityLabel={`${c.name ?? 'Traveler'}${c.unread > 0 ? `, ${c.unread} unread` : ''}`}
    >
      <Avatar url={c.avatarUrl} name={c.name} size={48} />
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{c.name ?? 'Traveler'}</AppText>
          <AppText variant="caption" color={colors.textMute}>{ago(c.lastAt)}</AppText>
        </View>
        <AppText
          variant="label"
          color={c.unread > 0 ? colors.textHi : colors.textLo}
          numberOfLines={1}
          style={styles.preview}
        >
          {c.lastMine ? 'You: ' : ''}{c.lastBody}
        </AppText>
      </View>
      {c.unread > 0 ? <View style={styles.badge}><AppText variant="caption" color={colors.onAccent}>{c.unread}</AppText></View> : null}
    </TouchableOpacity>
  );

  const inbox = (
    <>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10}>
          <AppText style={styles.back}>‹</AppText>
        </TouchableOpacity>
        <AppText variant="heading">Messages</AppText>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" size="large" color={colors.accent} /></View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(c) => c.otherId}
          renderItem={renderItem}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.md }]}
          refreshing={isRefetching}
          onRefresh={refetch}
          /* Requests sit ABOVE the inbox but are not part of it: they are people who are
             not yet allowed to reach you. Hidden entirely at zero rather than rendered as
             an empty row, so the inbox stays quiet when nobody is asking. */
          ListHeaderComponent={requestCount > 0 ? (
            <TouchableOpacity
              style={styles.requestRow}
              onPress={() => navigation.navigate('MessageRequests')}
              accessibilityRole="button"
              accessibilityLabel={`${requestCount} message ${requestCount === 1 ? 'request' : 'requests'}`}
            >
              <View style={styles.requestBadge}>
                <AppText variant="caption" color={colors.onAccent}>{requestCount}</AppText>
              </View>
              <AppText variant="bodySemi" style={{ flex: 1 }}>Message requests</AppText>
              <AppText variant="label" color={colors.textLo}>Review</AppText>
            </TouchableOpacity>
          ) : null}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo} style={styles.emptyText}>No messages yet.</AppText>
              <AppText variant="label" color={colors.textMute} style={styles.emptyText}>Reply to a story to start a conversation.</AppText>
            </View>
          )}
        />
      )}
    </>
  );

  if (!isDesktop) {
    return <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>{inbox}</SafeAreaView>;
  }
  return (
    <SafeAreaView style={[styles.container, styles.deskRow]} edges={['top', 'left', 'right']}>
      <View style={styles.deskList}>{inbox}</View>
      <View style={styles.deskPane}>
        {active ? (
          <DmThreadScreen key={active.otherUserId} navigation={paneNav} route={{ name: 'DmThread', params: { ...active, embedded: true } }} />
        ) : (
          <View style={styles.center}>
            <Icon name="comment" size={36} color={colors.textMute} />
            <AppText variant="heading" style={styles.emptyText}>Your messages</AppText>
            <AppText variant="label" color={colors.textLo} style={styles.emptyText}>Pick a conversation to read it here.</AppText>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.base, paddingHorizontal: space.base, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  requestBadge: { minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 80, gap: 4 },
  emptyText: { textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.md, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  back: { fontSize: 26, color: colors.textHi },
  content: { paddingVertical: space.xs },
  rowActive: { backgroundColor: colors.bgElevated },
  deskRow: { flexDirection: 'row' },
  deskList: { width: 380, borderRightWidth: 1, borderRightColor: colors.line },
  deskPane: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.base },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  name: { flex: 1 },
  preview: { marginTop: 2 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
