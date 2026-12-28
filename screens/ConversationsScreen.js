import React, { useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useConversations } from '../lib/social/hooks';
import { useMessageRequestCount } from '../lib/social/tagHooks';
import { Avatar, timeAgo } from '../components/social/PostCard';
import { AppText, colors, space, useLayout } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import DmThreadScreen from './DmThreadScreen';
import GroupThreadScreen from './GroupThreadScreen';
import { NewGroupSheet } from '../components/social/NewGroupSheet';
import { useMyGroups, useGroupsAvailable } from '../lib/social/groupHooks';
import { TAP } from '../lib/theme';
import { Spinner } from '../components/ui/Spinner';
import { useCalls } from '../lib/calls/CallContext';
import { useLocale } from '../providers/LocaleProvider';

// Compact relative time: 2m, 1h, 3d, else a short date.

// The user's 1:1 DM conversations — reached from the Feed chat icon. Tapping a row
// opens the thread. (Story replies create these; there's no separate inbox concept.)
export default function ConversationsScreen({ navigation }) {
  const { t } = useLocale();
  // Desktop is master-detail: the inbox stays put and the thread opens beside it.
  const { isDesktop } = useLayout();
  const { available: callsOn } = useCalls();
  const [active, setActive] = useState(null); // { otherUserId, otherName }
  const { session } = useSession();
  const meId = session?.user?.id ?? null;
  const insets = useSafeAreaInsets();
  const { data: conversations = [], isLoading, refetch, isRefetching } = useConversations(meId);
  // Backed by the same server function the requests list is, so the badge cannot
  // disagree with what the screen actually shows.
  const { data: requestCount = 0 } = useMessageRequestCount(!!meId);
  // Groups appear only once their migration is applied (useGroupsAvailable).
  const { data: groupsOn } = useGroupsAvailable(!!meId);
  const { data: groups = [] } = useMyGroups(meId);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const rows = useMemo(() => [
    ...groups.map((g) => ({ ...g, kind: 'group', key: `g:${g.id}` })),
    ...conversations.map((c) => ({ ...c, kind: 'dm', key: `d:${c.otherId}` })),
  ].sort((a, b) => String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? ''))), [groups, conversations]);

  const openGroup = (g) => {
    const params = { groupId: g.id, name: g.name };
    if (isDesktop) setActive(params); else navigation.navigate('GroupThread', params);
  };
  const open = (c) => {
    const params = { otherUserId: c.otherId, otherName: c.name ?? t('dm.chat') };
    if (isDesktop) setActive(params); else navigation.navigate('DmThread', params);
  };
  // The embedded thread's "back"/blocked exits close the pane instead of popping the stack.
  const paneNav = useMemo(() => ({ ...navigation, goBack: () => setActive(null), canGoBack: () => false }), [navigation]);

  const renderItem = ({ item }) => (item.kind === 'group' ? renderGroup(item) : renderDm(item));
  const renderGroup = (g) => (
    <TouchableOpacity
      style={[styles.row, isDesktop && active?.groupId === g.id && styles.rowActive]}
      onPress={() => openGroup(g)} activeOpacity={0.7} accessibilityRole="button"
      accessibilityLabel={g.unread > 0 ? t('dm.unreadN', { name: g.name, n: g.unread }) : g.name}
    >
      <View style={styles.groupAvatar}><Icon name="people" size={22} color={colors.textHi} /></View>
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{g.name}</AppText>
          <AppText variant="caption" color={colors.textMute}>{timeAgo(g.lastAt, t)}</AppText>
        </View>
        <AppText variant="label" color={g.unread > 0 ? colors.textHi : colors.textLo} numberOfLines={1} style={styles.preview}>
          {(g.lastBody === '📷' ? `📷 ${t('chat.aPhoto')}` : g.lastBody) ?? t('grp.groupTag')}
        </AppText>
      </View>
      {g.unread > 0 ? <View style={styles.badge}><AppText variant="caption" color={colors.onAccent}>{g.unread}</AppText></View> : null}
    </TouchableOpacity>
  );
  const renderDm = (c) => (
    <TouchableOpacity
      style={[styles.row, isDesktop && active?.otherUserId === c.otherId && styles.rowActive]}
      onPress={() => open(c)}
      activeOpacity={0.7}
      accessibilityRole="button"
      aria-pressed={isDesktop && active?.otherUserId === c.otherId}
      accessibilityLabel={c.unread > 0 ? t('dm.unreadN', { name: c.name ?? t('dm.someone'), n: c.unread }) : (c.name ?? t('dm.someone'))}
    >
      <Avatar url={c.avatarUrl} name={c.name} size={48} />
      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{c.name ?? t('dm.someone')}</AppText>
          <AppText variant="caption" color={colors.textMute}>{timeAgo(c.lastAt, t)}</AppText>
        </View>
        <AppText
          variant="label"
          color={c.unread > 0 ? colors.textHi : colors.textLo}
          numberOfLines={1}
          style={styles.preview}
        >
          {c.lastMine ? t('dm.you') : ''}{c.lastBody === '📷' ? `📷 ${t('chat.aPhoto')}` : c.lastBody}
        </AppText>
      </View>
      {c.unread > 0 ? <View style={styles.badge}><AppText variant="caption" color={colors.onAccent}>{c.unread}</AppText></View> : null}
    </TouchableOpacity>
  );

  const inbox = (
    <>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ppl.back')}>
          <Icon name="back" size={24} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('dm.messages')}</AppText>
        {meId && groupsOn ? (
          <View style={{ flexDirection: 'row' }}>
          {callsOn ? <TouchableOpacity style={TAP} onPress={() => navigation.navigate('CallHistory')} accessibilityRole="button" accessibilityLabel={t('call.history')}><Icon name="phone" size={20} color={colors.textHi} /></TouchableOpacity> : null}
          <TouchableOpacity style={TAP} onPress={() => setNewGroupOpen(true)} accessibilityRole="button" accessibilityLabel={t('grp.newGroup')}>
            <Icon name="plus" size={22} color={colors.textHi} />
          </TouchableOpacity>
          </View>
        ) : <View style={{ width: 26 }} />}
      </View>
      <NewGroupSheet visible={newGroupOpen} onClose={() => setNewGroupOpen(false)} meId={meId}
        onCreated={(groupId, name) => { setNewGroupOpen(false); openGroup({ id: groupId, name }); }} />

      {/* Signed out there is no inbox to be empty: say so and offer sign-in, rather than
          "No messages yet", which reads as an empty account. */}
      {!meId ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('dm.signedOut')}</AppText>
          <Button label={t('common.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
        </View>
      ) : isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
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
              accessibilityLabel={`${t('dm.requests')}: ${requestCount}`}
            >
              <View style={styles.requestBadge}>
                <AppText variant="caption" color={colors.onAccent}>{requestCount}</AppText>
              </View>
              <AppText variant="bodySemi" style={{ flex: 1 }}>{t('dm.requests')}</AppText>
              <AppText variant="meta" color={colors.textLo}>{t('dm.review')}</AppText>
            </TouchableOpacity>
          ) : null}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('dm.none')}</AppText>
              <AppText variant="meta" color={colors.textMute} style={styles.emptyText}>{t('pp.dmStart')}</AppText>
              <Button label={t('join.findTitle')} icon="people" full={false} onPress={() => navigation.navigate('Main', { screen: 'TripsTab' })} style={{ marginTop: space.base }} />
            </View>
          )}
        />
      )}
    </>
  );

  // Signed out, the reading pane has nothing to pick from: the sign-in prompt stands alone.
  if (!isDesktop || !meId) {
    return <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>{inbox}</SafeAreaView>;
  }
  return (
    <SafeAreaView style={[styles.container, styles.deskRow]} edges={['top', 'left', 'right']}>
      <View style={styles.deskList}>{inbox}</View>
      <View style={styles.deskPane}>
        {active?.groupId ? (
          <GroupThreadScreen key={active.groupId} navigation={paneNav} route={{ name: 'GroupThread', params: active }} />
        ) : active ? (
          <DmThreadScreen key={active.otherUserId} navigation={paneNav} route={{ name: 'DmThread', params: { ...active, embedded: true } }} />
        ) : (
          <View style={styles.center}>
            <Icon name="comment" size={36} color={colors.textMute} />
            <AppText variant="heading" style={styles.emptyText}>{t('dm.yours')}</AppText>
            <AppText variant="meta" color={colors.textLo} style={styles.emptyText}>{t('dm.pick')}</AppText>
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
  deskList: { width: 380, borderEndWidth: 1, borderEndColor: colors.line },
  deskPane: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.base },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  name: { flex: 1 },
  preview: { marginTop: 2 },
  groupAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
