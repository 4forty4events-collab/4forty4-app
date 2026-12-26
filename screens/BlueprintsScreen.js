import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useBlueprints, useRateBlueprint, useCloneBlueprint } from '../lib/coordination/hooks';
import { CloneProgress } from '../components/coordination/CloneProgress';
import { Avatar } from '../components/social/PostCard';
import { PersonLink } from '../components/common/PersonLink';
import { AppText, colors, space, radius, tint } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { useLocale } from '../providers/LocaleProvider';
import { errorText } from '../lib/i18n/errors';
import { imageVariant } from '../lib/images/variants';

const COVER_FALLBACK = [colors.forest, colors.forest];
const SCRIM = [tint(colors.shade, 0), tint(colors.shade, 0.4), tint(colors.shade, 0.93)];

function StarRow({ value, onRate }) {
  const { t } = useLocale();
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onRate(n)} style={styles.star} accessibilityRole="button" accessibilityLabel={t('bp.rate', { n })} aria-pressed={n <= value}>
          <Icon name="star" size={18} color={n <= value ? colors.star : 'rgba(255,255,255,0.45)'} fill={n <= value} />
        </Pressable>
      ))}
    </View>
  );
}

// Blueprints — a browsable gallery of public outings anyone can clone, customize, and
// rate. "Steal a perfect day": tap Clone to copy it into your own outings.
export default function BlueprintsScreen({ navigation }) {
  const { session } = useSession();
  const { market } = useMarket();
  const insets = useSafeAreaInsets();
  const userId = session?.user?.id ?? null;
  const { data: allBlueprints = [], isLoading } = useBlueprints(market);
  // A plan with no stops has nothing to copy, so it isn't offered.
  const blueprints = allBlueprints.filter((b) => b.itemCount > 0);
  const rate = useRateBlueprint();
  const clone = useCloneBlueprint(userId);
  const { t, isRTL } = useLocale();
  const [myRatings, setMyRatings] = useState({});
  const [cloningId, setCloningId] = useState(null);
  const [cloneTitle, setCloneTitle] = useState(null);
  const [cloneDone, setCloneDone] = useState(false);

  const onRate = (tripId, stars) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    setMyRatings((m) => ({ ...m, [tripId]: stars }));
    rate.mutate({ tripId, stars });
  };

  // While clone_trip runs: a loading sheet (see CloneProgress). The tick shows only once
  // the server has returned the new outing, then the workspace opens.
  const onClone = (bp) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    Alert.alert(t('bp.cloneQ'), t('bp.cloneBody', { t: bp.title }), [
      { text: t('bp.cancel'), style: 'cancel' },
      {
        text: t('bp.clone'),
        onPress: () => {
          setCloningId(bp.id);
          setCloneTitle(bp.title);
          setCloneDone(false);
          clone.mutate(bp.id, {
            onSuccess: (trip) => {
              setCloneDone(true);
              setTimeout(() => {
                setCloningId(null); setCloneDone(false);
                navigation.replace('TripWorkspace', { tripId: trip.id, title: trip.title, myRole: 'owner', justCreated: true });
              }, 420);
            },
            onError: (e) => {
              setCloningId(null); setCloneDone(false);
              Alert.alert(t('bp.cloneErr'), errorText(e, t));
            },
          });
        },
      },
    ]);
  };

  const renderItem = ({ item: bp }) => {
    const myStars = myRatings[bp.id] ?? Math.round(bp.ratingAvg);
    return (
      <View style={styles.card}>
        {bp.cover
          ? <ExpoImage source={{ uri: imageVariant(bp.cover, 'card') }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityLabel="" />
          : <LinearGradient colors={COVER_FALLBACK} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={SCRIM} style={StyleSheet.absoluteFill} pointerEvents="none" />

        {bp.creatorName ? (
          <PersonLink userId={bp.createdBy} name={bp.creatorName} style={styles.creator}>
            <Avatar url={bp.creatorAvatar} name={bp.creatorName} size={22} />
            <AppText variant="caption" color="#fff">{bp.creatorName}</AppText>
          </PersonLink>
        ) : null}

        <View style={styles.body}>
          <AppText variant="heading" color="#fff" numberOfLines={1} style={styles.title}>{bp.title}</AppText>
          <AppText variant="label" color="rgba(255,255,255,0.9)" style={styles.meta}>
            {t('pp.stopsN', { n: bp.itemCount })}
            {bp.ratingCount ? `  ·  ★ ${bp.ratingAvg.toFixed(1)} (${bp.ratingCount})` : ''}
            {bp.cloneCount ? `  ·  ↻ ${bp.cloneCount}` : ''}
          </AppText>

          <View style={styles.actions}>
            <StarRow value={myStars} onRate={(n) => onRate(bp.id, n)} />
            <TouchableOpacity accessibilityRole="button" style={styles.cloneBtn} onPress={() => onClone(bp)} disabled={cloningId === bp.id} activeOpacity={0.85}>
              {cloningId === bp.id
                ? <ActivityIndicator accessibilityLabel={t('bp.loading')} size="small" color={colors.onAccent} />
                : <><Icon name="plus" size={15} color={colors.onAccent} /><AppText variant="label" color={colors.onAccent}>{t('bp.clone')}</AppText></>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('bp.back')}><Icon name="back" size={24} color={colors.textHi} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <AppText variant="heading" accessibilityRole="header">{t('bp.title')}</AppText>
          <AppText variant="caption" color={colors.textLo}>{t('bp.sub')}</AppText>
        </View>
        <View style={{ width: 26 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel={t('bp.loading')} size="large" color={colors.accent} /></View>
      ) : (
        <FlatList
          data={blueprints}
          keyExtractor={(bp) => bp.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('bp.empty')}</AppText>
              <AppText variant="meta" color={colors.textMute} style={styles.emptyText}>{t('bp.emptyHint')}</AppText>
            </View>
          )}
        />
      )}

      <CloneProgress visible={!!cloningId} title={cloneTitle} done={cloneDone} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: 60, gap: 4 },
  emptyText: { textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, paddingTop: space.md, paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  back: { fontSize: 26, color: colors.textHi },
  content: { padding: space.base },
  card: { height: 200, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated2, marginBottom: space.md, justifyContent: 'flex-end' },
  creator: { position: 'absolute', top: space.md, start: space.md, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: tint(colors.shade, 0.5), borderRadius: radius.sm, paddingVertical: 4, paddingStart: 4, paddingEnd: 10 },
  body: { padding: space.base, gap: 6 },
  title: { fontSize: 20 },
  meta: {},
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  stars: { flexDirection: 'row', gap: 2 },
  star: { minWidth: 28, minHeight: 28, alignItems: 'center', justifyContent: 'center' }, // 24px+ target
  cloneBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 9, paddingHorizontal: 16, minWidth: 92, justifyContent: 'center' },
});
