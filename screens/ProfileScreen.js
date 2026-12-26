import React, { useEffect, useMemo, useState } from 'react';
import {
  View, TextInput, ScrollView, TouchableOpacity, Image, Share, Alert, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { compressAvatar } from '../lib/image';
import { blobFromUri, uploadBlobToR2 } from '../lib/r2';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { webBase, profileLink, shareContent } from '../lib/share';
import { errorText } from '../lib/i18n/errors';
import { useSettings, useUpdateSettings } from '../lib/profile/hooks';
import { CATEGORIES, CATEGORY_COLORS } from '../lib/categories';
import { AuthGateway } from '../components/auth/AuthGateway';
import { CreatorStats } from '../components/community/CreatorStats';
import { RequestPlaceModal } from '../components/coordination/RequestPlaceModal';
import { RadarTeaserCard } from '../components/radar/RadarTeaserCard';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useProfile, useUpdateProfile, useUpdateAvatar, useTravelStats } from '../lib/profile/hooks';
import { useFollowStats, usePassport } from '../lib/social/hooks';
import { useMyTrips } from '../lib/coordination/hooks';
import { Passport, PassportUnlocks } from '../components/social/Passport';
import { AppText, colors, space, radius, fonts, useLayout, tint } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { MessagesButton } from '../components/social/MessagesButton';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';

const LANGUAGES_SPOKEN = [
  ['fr', 'Français'], ['ar', 'العربية'], ['en', 'English'],
  ['ber', 'Tamazight'], ['sn', 'Shona'], ['nd', 'Ndebele'],
];

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

export default function ProfileScreen({ navigation }) {
  const { isDesktop } = useLayout();
  const { session } = useSession();
  const { market } = useMarket();
  const { t } = useLocale();
  const userId = session?.user?.id ?? null;

  const { data: profile, isLoading } = useProfile(userId);
  const { data: stats } = useTravelStats(userId, market);
  // Outings you're on (real trip memberships). Replaces the old 'Plans' tile, which
  // counted retired budget plans.
  const { data: myTrips } = useMyTrips(userId);
  const { data: passport, isLoading: passportLoading } = usePassport(userId);
  const { data: followStats } = useFollowStats(userId);
  const updateProfile = useUpdateProfile(userId);
  const updateAvatar = useUpdateAvatar(userId);
  const { data: settings } = useSettings(userId);
  const updateSettings = useUpdateSettings(userId);
  const shareProfile = async () => {
    const r = await shareContent({ title: profile?.full_name ?? 'Purday', text: t('join.profileText', { name: profile?.full_name ?? t('pp.explorer') }), url: profileLink(userId) });
    if (r === 'copied') Alert.alert(t('join.copied'));
  };
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Pick a photo, square-crop it (native editor), normalize to 512² + compress,
  // push to R2, then commit the URL — the header updates the moment it resolves.
  const changeAvatar = async () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (avatarUploading) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert(t('pp.permTitle'), t('pp.permBody')); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9,
    });
    if (res.canceled) return;
    setAvatarUploading(true);
    try {
      const optimized = await compressAvatar(res.assets[0].uri);
      const blob = await blobFromUri(optimized);
      const url = await uploadBlobToR2(blob, 'image/jpeg');
      await updateAvatar.mutateAsync(url);
    } catch (e) {
      Alert.alert(t('pp.uploadFail'), t('pp.uploadBody'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const onInvite = () => Share.share({
    message: t('profile.inviteMsg', { url: webBase() }),
  }).catch(() => {});

  const [bio, setBio] = useState('');
  const [favoriteCategories, setFav] = useState([]);
  const [interests, setInterests] = useState([]);
  const [languages, setLanguages] = useState([]);
  const [interestDraft, setInterestDraft] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setBio(profile.bio ?? '');
    setFav(profile.favoriteCategories ?? []);
    setInterests(profile.interests ?? []);
    setLanguages(profile.languages ?? []);
  }, [profile]);

  const dirty = useMemo(() => {
    if (!profile) return false;
    return (
      (profile.bio ?? '') !== bio ||
      !sameSet(profile.favoriteCategories ?? [], favoriteCategories) ||
      !sameSet(profile.interests ?? [], interests) ||
      !sameSet(profile.languages ?? [], languages)
    );
  }, [profile, bio, favoriteCategories, interests, languages]);

  const toggle = (setter, list, value) =>
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  const addInterest = () => {
    const v = interestDraft.trim();
    if (v && !interests.includes(v)) setInterests([...interests, v]);
    setInterestDraft('');
  };

  const save = () => updateProfile.mutate({ bio, favoriteCategories, interests, languages });

  // Logged out -> premium in-tab gateway. Success hot-swaps to the dashboard
  // below via the session state change; "guest" jumps to Explore.
  if (!session) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <AuthGateway onGuest={() => navigation.navigate('BrowseTab')} />
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.container, styles.center]} edges={['top', 'left', 'right']}>
        <Spinner size="large" color={colors.accent} />
      </SafeAreaView>
    );
  }

  const displayName = profile?.fullName || profile?.email || t('profile.explorer');
  const initial = (displayName[0] ?? '?').toUpperCase();

  const identityEl = (
    <>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={changeAvatar} activeOpacity={0.85} disabled={avatarUploading} style={styles.avatarWrap} accessibilityLabel={t('pp.changePic')} accessibilityRole="button">
            {profile?.avatarUrl
              ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} />
              : <View style={[styles.avatar, styles.avatarFallback]}><AppText color={colors.onAccent} style={styles.avatarInitial}>{initial}</AppText></View>}
            {avatarUploading
              ? <View style={styles.avatarOverlay}><Spinner color="#fff" /></View>
              : <View style={styles.avatarBadge}><Icon name="edit" size={12} color={colors.onAccent} /></View>}
          </TouchableOpacity>
          <View style={styles.identity}>
            <AppText variant="title" numberOfLines={1}>{displayName}</AppText>
            {profile?.email ? <AppText variant="meta" color={colors.textLo} numberOfLines={1} style={styles.email}>{profile.email}</AppText> : null}
          </View>
          <MessagesButton userId={session?.user?.id} />
          <TouchableOpacity style={styles.gearBtn} onPress={() => navigation.navigate('Settings')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('settings.title')}>
            <Icon name="settings" size={22} color={colors.textHi} />
          </TouchableOpacity>
        </View>

        <View style={styles.statsRow}>
          {[['placesExplored', 'profile.statsExplored', stats?.placesExplored], ['placesSaved', 'profile.statsSaved', stats?.placesSaved], ['outings', 'profile.statsOutings', myTrips ? myTrips.length : null], ['categoriesExplored', 'profile.statsCategories', stats?.categoriesExplored]].map(([key, label, value]) => (
            <View key={key} style={styles.statTile}>
              <AppText variant="title">{value ?? '—'}</AppText>
              <AppText variant="caption" color={colors.textLo} style={styles.statLabel}>{t(label)}</AppText>
            </View>
          ))}
        </View>
        {stats?.topCategory ? (
          <AppText variant="meta" color={colors.textLo} style={styles.topCat}>{t('profile.mostExplored')}: <AppText variant="label" color={colors.textHi}>{t(`now.c_${stats.topCategory}`)}</AppText></AppText>
        ) : null}

        {/* Your Passport and what exploring unlocks next. Same component the
            public profile uses, so what you see is what other people see. */}
        <View style={styles.passportWrap}>
          <Passport passport={passport} name={profile?.full_name || null} loading={passportLoading} />
          <PassportUnlocks passport={passport} />
        </View>

        <View style={styles.followRow}>
          <TouchableOpacity accessibilityRole="button" style={styles.followStat} onPress={() => navigation.navigate('FollowList', { userId, mode: 'followers', title: t('pp.followers') })}>
            <AppText variant="bodySemi">{followStats?.followers ?? 0}</AppText>
            <AppText variant="meta" color={colors.textLo}>{t('pp.followers')}</AppText>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={styles.followStat} onPress={() => navigation.navigate('FollowList', { userId, mode: 'following', title: t('pp.following') })}>
            <AppText variant="bodySemi">{followStats?.following ?? 0}</AppText>
            <AppText variant="meta" color={colors.textLo}>{t('pp.following')}</AppText>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={[styles.followStat, styles.activityLink]} onPress={() => navigation.navigate('Activity')}>
            <Icon name="people" size={18} color={colors.accent2} />
            <AppText variant="label" color={colors.accent2}>{t('pp.activity')}</AppText>
          </TouchableOpacity>
        </View>

        <View style={styles.reach}>
          <Button label={t('join.shareProfile')} icon="share" variant="secondary" full={false} onPress={shareProfile} />
          <Button label={t('pp.findPeople')} icon="search" variant="secondary" full={false} onPress={() => navigation.navigate('Search', { kind: 'people' })} />
        </View>
        {settings && settings.profileVisibility !== 'public' ? (
          <View style={styles.hiddenNote}>
            <AppText variant="meta" color={colors.textLo} style={{ flex: 1, minWidth: 200 }}>{t('pp.hiddenNote')}</AppText>
            <Button label={t('pp.letFind')} variant="ghost" full={false} loading={updateSettings.isPending} onPress={() => updateSettings.mutate({ profileVisibility: 'public' }, { onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) })} />
          </View>
        ) : null}

        <CreatorStats userId={userId} />
    </>
  );
  const radarEl = (
    <>
        {/* Flagship showcase — standalone asset card with breathing room above & below. */}
        <View style={styles.radarSlot}>
          <RadarTeaserCard onPress={() => navigation.navigate('Radar')} />
        </View>
    </>
  );
  const opsEl = (
    <>
        {/* Operational actions — one grouped list with inset hairline separators. */}
        <View style={styles.actionCard}>
          <TouchableOpacity style={styles.actionRow} onPress={() => navigation.navigate('Enquiries')} activeOpacity={0.7} accessibilityRole="link">
            <Icon name="comment" size={20} color={colors.accent} />
            <AppText variant="bodyMed" style={styles.actionLabel}>{t('enq.history')}</AppText>
            <Icon name="forward" size={18} color={colors.textMute} />
          </TouchableOpacity>
          <View style={styles.actionDivider} />
          <TouchableOpacity accessibilityRole="button" style={styles.actionRow} onPress={() => navigation.navigate('Merch')} activeOpacity={0.7}>
            <Icon name="bag" size={20} color={colors.accent} />
            <AppText variant="bodyMed" style={styles.actionLabel}>{t('pp.merch')}</AppText>
            <Icon name="forward" size={18} color={colors.textMute} />
          </TouchableOpacity>
          <View style={styles.actionDivider} />
          <TouchableOpacity accessibilityRole="button" style={styles.actionRow} onPress={() => navigation.navigate('OrganizerHub')} activeOpacity={0.7}>
            <Icon name="ticket" size={20} color={colors.accent} />
            <AppText variant="bodyMed" style={styles.actionLabel}>{t('organizer.manageBusiness')}</AppText>
            <Icon name="forward" size={18} color={colors.textMute} />
          </TouchableOpacity>
          <View style={styles.actionDivider} />
          <TouchableOpacity accessibilityRole="button" style={styles.actionRow} onPress={() => setSuggestOpen(true)} activeOpacity={0.7}>
            <Icon name="pin" size={20} color={colors.accent} />
            <AppText variant="bodyMed" style={styles.actionLabel}>{t('coordination.suggestPlace')}</AppText>
            <Icon name="forward" size={18} color={colors.textMute} />
          </TouchableOpacity>
          <View style={styles.actionDivider} />
          <TouchableOpacity accessibilityRole="button" style={styles.actionRow} onPress={onInvite} activeOpacity={0.7}>
            <Icon name="send" size={20} color={colors.accent} />
            <AppText variant="bodyMed" style={styles.actionLabel}>{t('pp.invite')}</AppText>
            <Icon name="forward" size={18} color={colors.textMute} />
          </TouchableOpacity>
        </View>
    </>
  );
  const editEl = (
    <>
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('profile.bio')}</AppText>
        <TextInput
          style={[styles.input, styles.bio]}
          value={bio} onChangeText={setBio}
          placeholder={t('profile.bioPlaceholder')} placeholderTextColor={colors.textMute}
          multiline maxLength={200}
        />

        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('profile.favoriteCategories')}</AppText>
        <View style={styles.wrapRow}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={t(`now.c_${c}`)} selected={favoriteCategories.includes(c)} tint={CATEGORY_COLORS[c]} onPress={() => toggle(setFav, favoriteCategories, c)} style={styles.pill} />
          ))}
        </View>

        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('profile.interests')}</AppText>
        <View style={styles.interestInputRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={interestDraft} onChangeText={setInterestDraft}
            placeholder={t('profile.interestsPlaceholder')} placeholderTextColor={colors.textMute}
            autoCapitalize="none" returnKeyType="done" onSubmitEditing={addInterest}
          />
          <Button label={t('common.add')} full={false} onPress={addInterest} style={styles.addBtn} />
        </View>
        {interests.length > 0 && (
          <View style={styles.wrapRow}>
            {interests.map((tg) => (
              <TouchableOpacity accessibilityRole="button" key={tg} style={styles.tagChip} onPress={() => setInterests(interests.filter((x) => x !== tg))}>
                <AppText variant="label" color={colors.accent2}>{tg}  ✕</AppText>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('profile.languagesSpoken')}</AppText>
        <View style={styles.wrapRow}>
          {LANGUAGES_SPOKEN.map(([code, label]) => (
            <Chip key={code} label={label} selected={languages.includes(code)} onPress={() => toggle(setLanguages, languages, code)} style={styles.pill} />
          ))}
        </View>
    </>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAwareView>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, isDesktop && styles.deskContent]} keyboardShouldPersistTaps="handled">
        {isDesktop ? (
          // Desktop: who you are + what you can do on the left, your editable
          // profile and the Radar on the right.
          <View style={styles.deskRow}>
            <View style={styles.deskLeft}>{identityEl}{opsEl}</View>
            <View style={styles.deskRight}>{radarEl}{editEl}</View>
          </View>
        ) : (
          <>{identityEl}{radarEl}{opsEl}{editEl}</>
        )}
        <View style={{ height: 90 }} />
      </ScrollView>
      </KeyboardAwareView>

      {dirty && (
        <View style={styles.saveBar}>
          <Button label={t('common.saveChanges')} loading={updateProfile.isPending} onPress={save} />
        </View>
      )}

      <RequestPlaceModal visible={suggestOpen} onClose={() => setSuggestOpen(false)} userId={userId} market={market} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  deskContent: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: space.xl },
  deskRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl },
  deskLeft: { width: 440 },
  deskRight: { flex: 1, minWidth: 0 },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { justifyContent: 'center', alignItems: 'center' },
  content: { padding: space.lg, paddingTop: space.md },

  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.base },
  avatarWrap: { width: 60, height: 60 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.bgElevated2 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  avatarOverlay: { position: 'absolute', width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  avatarBadge: { position: 'absolute', bottom: -2, end: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.bgBase, alignItems: 'center', justifyContent: 'center' },
  // lineHeight must be >= fontSize or the glyph clips (AppText inherits the body
  // variant's tighter lineHeight when only fontSize is overridden).
  avatarInitial: { fontSize: 26, lineHeight: 32, fontFamily: fonts.bodyBold, includeFontPadding: false, textAlignVertical: 'center' },
  identity: { flex: 1 },
  email: { marginTop: 2 },
  gearBtn: { padding: 6 },
  gear: { fontSize: 24, color: colors.textHi },

  statsRow: { flexDirection: 'row', gap: space.base, marginBottom: space.sm },
  passportWrap: { marginTop: space.lg, gap: space.md },
  statTile: { flex: 1, paddingVertical: space.md, borderTopWidth: 2, borderTopColor: colors.textHi },
  statLabel: { marginTop: 3 },
  topCat: { marginTop: 6 },
  reach: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  hiddenNote: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginTop: space.md },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: space.xl, marginTop: space.md },
  followStat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  activityLink: { marginStart: 'auto', gap: 5 },
  // Flagship showcase gets deliberate air above (from the grids) and below (the list).
  radarSlot: { marginTop: space.xxl, marginBottom: space.xl },

  // Operational actions: one grouped card, light rows, inset hairline separators.
  actionCard: { borderTopWidth: 1, borderColor: colors.line },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 54, borderBottomWidth: 1, borderBottomColor: colors.line },
  actionLabel: { flex: 1 },
  actionDivider: { height: 0 },

  sectionLabel: { marginTop: space.xxl, marginBottom: space.md },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.md, padding: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  bio: { minHeight: 64, textAlignVertical: 'top' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pill: { paddingVertical: 8, paddingHorizontal: 15 },
  interestInputRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  addBtn: { paddingHorizontal: space.base },
  tagChip: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: 13 },

  saveBar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.base, backgroundColor: colors.bgBase, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
