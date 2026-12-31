import React, { useCallback, useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { View, FlatList, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useNotifications, useMarkAllRead, useMarkRead, useActorProfiles } from '../lib/notifications/hooks';
import { DeviceAlerts } from '../components/notifications/DeviceAlerts';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, radius } from '../lib/theme';
import { Spinner } from '../components/ui/Spinner';
import { Button } from '../components/ui/Button';
import { eventWhen } from '../lib/events/status';
import { intlLocale } from '../lib/i18n/intl';

// Social (person-driven) types vs system (discovery-driven) types. Drives the tabs
// and whether a row renders an actor avatar.
const ACTIVITY_TYPES = new Set(['message', 'story_like', 'new_follower', 'trip_invite', 'trip_joined', 'trip_message', 'birthday', 'group_message', 'group_added', 'call_missed', 'message_request', 'tag_request', 'tag_accepted']);
const TYPE_ICON = {
  event_reminder: 'clock', event_change: 'calendar', nearby_alert: 'pin', recommendation: 'spark', organizer_update: 'bell',
  radar_alert: 'radar', registration_closing: 'calendar', date_approaching: 'calendar', feedback_prompt: 'edit',
  message: 'comment', story_like: 'heart', new_follower: 'plus', trip_invite: 'compass', trip_joined: 'people', trip_message: 'comment', birthday: 'gift',
  group_message: 'people', group_added: 'people', call_missed: 'phone', message_request: 'comment', tag_request: 'people', tag_accepted: 'people',
};
const TABS = [['all', 'pp.nAll'], ['activity', 'pp.nActivity'], ['system', 'pp.nSystem']];

function relativeTime(iso, t) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return t('notifications.justNow');
  if (min < 60) return t('notifications.minutesAgo', { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t('notifications.hoursAgo', { n: hr });
  return t('notifications.daysAgo', { n: Math.floor(hr / 24) });
}

// The server writes these in English. When we know who acted, say it in the app's language.
const PERSON_KEYS = { new_follower: 'ntf.follower', message: 'ntf.message', story_like: 'ntf.storyLike', trip_invite: 'ntf.invite', birthday: 'ntf.birthday', call_missed: 'call.missedFrom' };
function wording(n, actor, t, locale) {
  if (n.change?.change) {
    const c = n.change; const at = (iso, known) => eventWhen({ startTime: iso, startTimeKnown: known, market: n.market }, locale);
    return { title: t(`ntf.ev_${c.change}`, { e: c.event }), body: c.change === 'moved' && c.from && c.to ? t('ntf.ev_movedBody', { a: at(c.from, c.fromKnown), b: at(c.to, c.toKnown) }) : null };
  }
  const key = n.type === 'message' && /request$/.test(n.title ?? '') ? 'ntf.request' : PERSON_KEYS[n.type];
  if (n.type === 'trip_joined' && actor?.name) return { title: t(n.others > 0 ? 'ntf.joinedN' : 'ntf.joined', { name: actor.name, n: n.others }), body: n.tripTitle ?? null };
  if (n.type === 'trip_message' && n.tripTitle) return { title: n.tripTitle, body: t('ntf.tripMsg') };
  if (!key || !actor?.name) return { title: n.title, body: n.body };
  return { title: t(key, { name: actor.name }), body: n.type === 'new_follower' || n.type === 'birthday' || key === 'ntf.request' ? null : n.body };
}

export default function NotificationsScreen({ navigation }) {
  const { session } = useSession();
  const { t, language } = useLocale();
  const userId = session?.user?.id ?? null;

  const [tab, setTab] = useState('all');
  const insets = useSafeAreaInsets();
  const { items, isLoading, refetch, isRefetching, fetchNextPage, hasNextPage, isFetchingNextPage } = useNotifications(userId);
  const markAll = useMarkAllRead(userId);
  const markOne = useMarkRead(userId);

  const filtered = useMemo(() => {
    if (tab === 'activity') return items.filter((n) => ACTIVITY_TYPES.has(n.type));
    if (tab === 'system') return items.filter((n) => !ACTIVITY_TYPES.has(n.type));
    return items;
  }, [items, tab]);

  // Resolve avatars for the acting users behind social notifications.
  const actorIds = useMemo(() => filtered.map((n) => n.actorId).filter(Boolean), [filtered]);
  const { data: actors = {} } = useActorProfiles(actorIds);

  const onPressItem = useCallback((n) => {
    if (!n.isRead) markOne.mutate(n.id);
    if (n.link?.screen) navigation.navigate(n.link.screen, n.link.params);
  }, [markOne, navigation]);

  const onEndReached = () => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); };

  const renderItem = ({ item: n }) => {
    const actor = n.actorId ? actors[n.actorId] : null;
    const { title, body } = wording(n, actor, t, intlLocale(language));
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${n.isRead ? '' : `${t('pp.unread')}. `}${title}${body ? `. ${body}` : ''}`} style={[styles.card, !n.isRead && styles.cardUnread]} onPress={() => onPressItem(n)} activeOpacity={0.7}>
        {actor ? (
          <Avatar url={actor.avatarUrl} name={actor.name} size={40} />
        ) : (
          <View style={styles.iconWrap}><Icon name={TYPE_ICON[n.type] ?? 'bell'} size={20} color={colors.accent} /></View>
        )}
        <View style={styles.body}>
          <AppText variant="caption" color={colors.textMute}>{relativeTime(n.createdAt, t)}</AppText>
          <AppText variant="bodySemi" numberOfLines={2} style={styles.title}>{title}</AppText>
          {body ? <AppText variant="meta" color={colors.textLo} numberOfLines={2} style={styles.text}>{body}</AppText> : null}
        </View>
        {!n.isRead ? <View style={styles.dot} /> : null}
      </TouchableOpacity>
    );
  };

  const allRead = items.every((n) => n.isRead);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('ppl.back')} onPress={() => leave(navigation)} hitSlop={10}>
          <Icon name="back" size={24} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('notifications.title')}</AppText>
        {userId ? (
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: markAll.isPending || allRead }} onPress={() => markAll.mutate()} hitSlop={8} disabled={markAll.isPending || allRead}>
            <AppText variant="label" color={allRead ? colors.textMute : colors.accent2}>{t('notifications.markAllRead')}</AppText>
          </TouchableOpacity>
        ) : <View style={{ width: 24 }} />}
      </View>

      {/* Signed out there is no feed to be "all caught up" on: say so and offer sign-in. */}
      {!userId ? (
        <View style={[styles.center, styles.signedOut]}>
          <AppText variant="body" color={colors.textLo} style={styles.signedOutText}>{t('notifications.signedOut')}</AppText>
          <Button label={t('common.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
        </View>
      ) : (
      <>
      <View style={styles.tabs} >
        {TABS.map(([key, label]) => <Chip key={key} label={t(label)} selected={tab === key} onPress={() => setTab(key)} />)}
      </View>

      <DeviceAlerts quiet />
      {isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(n) => n.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.md }]}
          ListEmptyComponent={<View style={styles.center}><AppText variant="body" color={colors.textLo}>{t('notifications.empty')}</AppText></View>}
          ListFooterComponent={isFetchingNextPage ? <Spinner style={{ paddingVertical: 18 }} color={colors.textLo} /> : null}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
          refreshing={isRefetching}
          onRefresh={refetch}
        />
      )}
      </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.md, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  back: { fontSize: 26, color: colors.textHi },
  signedOut: { gap: space.base, paddingHorizontal: space.xl },
  signedOutText: { textAlign: 'center', lineHeight: 21 },
  tabs: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.base, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  content: { paddingVertical: space.sm },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.base, paddingHorizontal: space.base, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  cardUnread: { backgroundColor: colors.bgElevated },
  iconWrap: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.bgElevated2, alignItems: 'center', justifyContent: 'center' },
  icon: { fontSize: 20 },
  body: { flex: 1 },
  title: { marginTop: 3 },
  text: { marginTop: 2, lineHeight: 18 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent2, marginTop: 6 },
});
