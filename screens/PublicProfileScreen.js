import { CollectionGlyph } from '../components/collections/CollectionGlyph';
import { leave } from '../lib/leave';
import React, { useState } from 'react';
import { View, Image, ScrollView, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useMessagePermission } from '../lib/social/tagHooks';
import { canMessage } from '../lib/social/context';
import { usePublicProfile, useFollowStats, useToggleFollow, usePassport } from '../lib/social/hooks';
import { usePublicCollections } from '../lib/collections/hooks';
import { TrustBadge } from '../components/safety/TrustBadge';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { useRelationship } from '../lib/safety/hooks';
import { useLocale } from '../providers/LocaleProvider';
import { useMarket } from '../providers/MarketProvider';
import { FollowButton } from '../components/social/FollowButton';
import { OpenOutings } from '../components/coordination/OpenOutings';
import { Button } from '../components/ui/Button';
import { profileLink, shareContent } from '../lib/share';
import { errorText } from '../lib/i18n/errors';
import { Passport, PassportUnlocks } from '../components/social/Passport';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';

function CountStat({ n, label, onPress }) {
  return (
    <TouchableOpacity accessibilityRole="button" style={styles.stat} onPress={onPress} disabled={!onPress}>
      <AppText variant="title">{n}</AppText>
      <AppText variant="caption" color={colors.textLo}>{label}</AppText>
    </TouchableOpacity>
  );
}

// Someone else's profile — a PASSPORT, not a social profile.
//
// The passport leads, because the question this screen should answer is "how does this
// person experience the world?", not "how popular are they?". Follower counts are still
// here but demoted below it.
//
// There is no Message button on a stranger's profile (Design Bible §2). It appears once there is
// something between you: a shared outing or place, a conversation, or messaging you have earned.
// On your own profile the passport is followed by the progression ladder.
export default function PublicProfileScreen({ route, navigation }) {
  const { session } = useSession();
  const { t } = useLocale();
  const { market } = useMarket();
  const viewerId = session?.user?.id ?? null;
  const userId = route.params?.userId;
  const isSelf = viewerId && viewerId === userId;
  const { data: perm } = useMessagePermission(userId, !!viewerId && !isSelf);
  const [safetyOpen, setSafetyOpen] = useState(false);

  // The viewer's own relationship to this person. Note this never reveals the reverse
  // direction: if THEY blocked the viewer, their content is simply absent (RLS), and
  // nothing on this screen says so. Announcing it is what turns a block into a taunt.
  const { data: rel } = useRelationship(!isSelf ? userId : null);
  const isBlocked = !!rel?.blocked;

  const { data: profile, isLoading, isError, refetch } = usePublicProfile(userId);
  const { data: stats } = useFollowStats(userId);
  const { data: collections = [] } = usePublicCollections(userId);
  const { data: passport, isLoading: passportLoading } = usePassport(userId);
  const toggle = useToggleFollow(viewerId);

  const name = profile?.full_name || t('pp.explorer');
  const initial = (name[0] ?? '?').toUpperCase();
  const isFollowing = !!stats?.isFollowing;

  const onFollow = () => {
    if (!viewerId) { navigation.navigate('SignIn'); return; }
    toggle.mutate({ targetId: userId, follow: !isFollowing }, { onError: (e) => Alert.alert(t('join.followErr'), errorText(e, t)) });
  };
  const onShare = async () => {
    const r = await shareContent({ title: name, text: t('join.profileText', { name }), url: profileLink(userId) });
    if (r === 'copied') Alert.alert(t('join.copied'));
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ppl.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('pp.profile')}</AppText>
        {isSelf || !viewerId ? (
          <View style={{ width: 22 }} />
        ) : (
          <TouchableOpacity
            onPress={() => setSafetyOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('safety.manageSomeone')}
          >
            <Icon name="more" size={22} color={colors.textHi} />
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : isBlocked ? (
        <View style={styles.center}>
          <AppText variant="heading" style={styles.blockedTitle}>{t('safety.blockedEmpty')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.blockedBody}>{t('safety.blockedEmptyBody')}</AppText>
          <TouchableOpacity accessibilityRole="button" onPress={() => setSafetyOpen(true)} style={styles.blockedAction}>
            <AppText variant="bodySemi" color={colors.accent}>{t('safety.unblock')}</AppText>
          </TouchableOpacity>
        </View>
      ) : !profile ? (
        <View style={[styles.center, { gap: space.base }]}>
          <AppText variant="heading" style={styles.blockedTitle}>{t(isError ? 'err.network' : 'join.noPerson')}</AppText>
          {isError ? <Button label={t('err.retry')} full={false} onPress={() => refetch()} /> : null}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.headRow}>
            {profile?.avatar_url
              ? <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
              : <View style={[styles.avatar, styles.avatarFallback]}><AppText color={colors.onAccent} style={styles.avatarInitial}>{initial}</AppText></View>}
            <View style={styles.identity}>
              <View style={styles.nameRow}>
                <AppText variant="title" numberOfLines={1}>{name}</AppText>
                <TrustBadge tier={profile?.trust_tier} compact />
              </View>
            </View>
          </View>

          <View style={styles.acts}>
            {isSelf ? null : <FollowButton isFollowing={isFollowing} loading={!!viewerId && !stats} onPress={onFollow} />}
            {canMessage(perm) ? <Button label={t('pp.message')} icon="comment" variant="secondary" full={false} onPress={() => navigation.navigate('DmThread', { otherUserId: userId, otherName: name })} /> : null}
            <Button label={t('join.shareProfile')} icon="share" variant="secondary" full={false} onPress={onShare} />
          </View>

          <OpenOutings navigation={navigation} hostId={userId} userId={viewerId} title={t('join.hosts')} style={{ marginBottom: 0 }} />

          <Passport passport={passport} name={name} loading={passportLoading} />

          {/* Your own progression — what exploring unlocks next. */}
          {isSelf ? <PassportUnlocks passport={passport} /> : null}

          <View style={styles.statsRow}>
            <CountStat n={stats?.followers ?? 0} label={t('pp.followers')} onPress={() => navigation.navigate('FollowList', { userId, mode: 'followers', title: t('pp.followers') })} />
            <CountStat n={stats?.following ?? 0} label={t('pp.following')} onPress={() => navigation.navigate('FollowList', { userId, mode: 'following', title: t('pp.following') })} />
          </View>

          <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('pp.sharedCols')}</AppText>
          {collections.length === 0 ? (
            <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('pp.noCols')}</AppText>
          ) : (
            collections.map((c) => (
              <TouchableOpacity accessibilityRole="button" key={c.id} style={styles.colRow} onPress={() => navigation.navigate('PublicCollection', { collection: c })}>
                <CollectionGlyph value={c.emoji} size={26} />
                <View style={{ flex: 1 }}>
                  <AppText variant="bodySemi" numberOfLines={1}>{c.name}</AppText>
                  <AppText variant="meta" color={colors.textLo}>{c.count === 1 ? t('sv.place1') : t('sv.placeN', { n: c.count })}</AppText>
                </View>
                <Icon name="forward" size={18} color={colors.textMute} />
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      <PersonSafetySheet
        visible={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        userId={userId}
        name={profile?.full_name}
        market={market}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: space.base, gap: space.md },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.base },
  avatar: { width: 68, height: 68, borderRadius: 34 },
  avatarFallback: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 26, fontWeight: '700' },
  identity: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  statsRow: { flexDirection: 'row', gap: space.xl, paddingVertical: space.xs },
  stat: { alignItems: 'flex-start', gap: 2 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  sectionLabel: { marginTop: space.sm },
  empty: { paddingVertical: space.sm },
  colRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  colEmoji: { width: 40, textAlign: 'center' },
  blockedTitle: { textAlign: 'center', marginBottom: space.sm },
  blockedBody: { textAlign: 'center', paddingHorizontal: space.xl },
  blockedAction: { marginTop: space.lg, paddingVertical: space.sm, paddingHorizontal: space.base },
});
