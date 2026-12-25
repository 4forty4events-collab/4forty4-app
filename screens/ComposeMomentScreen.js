import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, TextInput, Image, ScrollView, TouchableOpacity, Pressable, ActivityIndicator, Alert, Switch, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { setTripPublic } from '../lib/coordination/coordinationRepository';
import { useLocale } from '../providers/LocaleProvider';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useLocation } from '../providers/LocationProvider';
import { blobFromUri, uploadBlobToR2 } from '../lib/r2';
import { compressForUpload } from '../lib/image';
import { useCreatePost } from '../lib/social/hooks';
import { COMPOSER_TYPES, experienceMeta } from '../lib/social/experiences';
import { VenuePickerModal } from '../components/coordination/VenuePickerModal';
import { VerifiedCelebration } from '../components/social/VerifiedCelebration';
import { AppText, colors, space, radius, fonts, TAP } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { errorText } from '../lib/i18n/errors';

const MAX_PHOTOS = 4;

// Share Your Experience — the Explorer Network's create flow.
//
// This is not "post a photo". The user declares WHEN the experience is happening, and
// that declaration is what the feed ranks on. Two rules keep it honest:
//
//   - "Live Now" and "On My Way" are about a specific place, so they require one.
//   - "Live Now" is the only claim the app can check, and it is checked SERVER-SIDE:
//     we send coordinates to create_experience_post, which measures the distance to the
//     tagged place and decides. If it doesn't check out the post is stored as a Memory,
//     and we say so rather than pretending it worked.
export default function ComposeMomentScreen({ navigation, route }) {
  const { session } = useSession();
  const { market } = useMarket();
  const { coords, status: locStatus, request: requestLocation } = useLocation();
  const userId = session?.user?.id ?? null;

  const [place, setPlace] = useState(route?.params?.place ?? null); // { kind, id, name } | null
  const [type, setType] = useState(route?.params?.experienceType ?? 'memory');
  // The outing this post came out of, when the composer was opened from one.
  // `posts.trip_id` and create_experience_post's p_trip have existed since Stage 5A;
  // until now nothing passed them, so the column was never populated. Arriving here from
  // the end-of-outing summary is that missing entry point.
  const tripId = route?.params?.tripId ?? null;
  const tripTitle = route?.params?.tripTitle ?? null;
  const { t, isRTL } = useLocale();
  // Owners of a private outing may also share its route: the post then shows the day and
  // anyone can copy it (it becomes a public blueprint). Off by default, never implied.
  const tripMeta = useQuery({
    queryKey: ['tripMeta', tripId],
    enabled: !!tripId,
    queryFn: async () => (await supabase.from('collaborative_trips').select('id, created_by, is_public').eq('id', tripId).maybeSingle()).data ?? null,
  });
  const [shareRoute, setShareRoute] = useState(false);
  // Opened from a live stop's Capture: the moment attaches to that stop automatically.
  const tripItemId = route?.params?.tripItemId ?? null;
  const [photoUrls, setPhotoUrls] = useState([]);
  const [body, setBody] = useState('');
  const [uploading, setUploading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [verifiedResult, setVerifiedResult] = useState(null);
  const create = useCreatePost();

  const meta = experienceMeta(type);
  const needsPlace = meta.requiresPlace && !place;
  // A post needs *something* to say — a photo or words. "On my way to Tipaza" is a
  // legitimate post with no picture yet.
  const hasContent = photoUrls.length > 0 || body.trim().length > 0;

  const addPhoto = async () => {
    if (photoUrls.length >= MAX_PHOTOS) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert(t('mom.permTitle'), t('mom.permBody')); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (res.canceled) return;
    const asset = res.assets[0];
    setUploading(true);
    try {
      const optimized = await compressForUpload(asset.uri, asset.width, asset.height);
      const blob = await blobFromUri(optimized);
      const url = await uploadBlobToR2(blob, 'image/jpeg');
      setPhotoUrls((p) => [...p, url]);
    } catch (e) {
      Alert.alert(t('mom.uploadFail'), errorText(e, t));
    } finally {
      setUploading(false);
    }
  };

  // Picking "Live Now" needs location up front, so the verification line can tell the
  // user what will happen BEFORE they write the post.
  const onSelectType = async (next) => {
    setType(next);
    if (experienceMeta(next).requiresPlace && !place) setPickerOpen(true);
    if (next === 'live' && !coords) {
      setLocating(true);
      try { await requestLocation(); } finally { setLocating(false); }
    }
  };

  const submit = async () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (!hasContent) { Alert.alert(t('mom.needTitle'), t('mom.needBody')); return; }
    if (needsPlace) { setPickerOpen(true); return; }

    // Last chance to get a fix — without one, a live claim can only be a memory.
    let where = coords;
    if (type === 'live' && !where) {
      setLocating(true);
      try { where = await requestLocation(); } finally { setLocating(false); }
    }

    create.mutate(
      { body, photoUrls, place, market, experienceType: type, coords: where, tripId, tripItemId },
      {
        onSuccess: async (res) => {
          if (shareRoute && tripId) {
            try { await setTripPublic(tripId, true); }
            catch { Alert.alert(t('day.routeFailTitle'), t('day.routeFail')); }
          }
          // Say plainly when the claim was downgraded — never silently.
          if (type === 'live' && res?.verification !== 'verified') {
            Alert.alert(
              t('mom.downTitle'),
              t('mom.downBody', { place: place?.name ?? t('mom.thisPlace') }),
              [{ text: t('mom.ok'), onPress: () => leave(navigation) }],
            );
            return;
          }
          // Earning the badge is the moment worth marking. The confirmation screen owns
          // the exit — it dismisses itself.
          if (res?.verification === 'verified') { setVerifiedResult(res); return; }
          leave(navigation);
        },
        onError: (e) => Alert.alert(t('mom.shareFail'), errorText(e, t)),
      },
    );
  };

  // What the user is promised before posting, stated in terms they can act on.
  const verificationHint = () => {
    if (type !== 'live') return null;
    if (!place) return t('mom.hPick');
    if (locStatus === 'denied') return t('mom.hDenied');
    if (locating || (!coords && locStatus === 'requesting')) return t('mom.hLocating');
    if (!coords) return t('mom.hWill');
    return t('mom.hConfirm', { place: place.name });
  };
  const hint = verificationHint();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAwareView style={styles.flex}>
        <View style={styles.header}>
          <TouchableOpacity style={TAP} onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('mom.close')}><Icon name="close" size={22} color={colors.textHi} /></TouchableOpacity>
          <AppText variant="heading">{t('mom.title')}</AppText>
          <View style={{ width: 22 }} />
        </View>

        <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* When is this happening? The answer drives the badge and the feed's ranking. */}
          <View style={styles.typeRow}>
            {COMPOSER_TYPES.map((id) => {
              const m = experienceMeta(id);
              const on = type === id;
              return (
                <Pressable
                  key={id}
                  style={[styles.typeChip, on && { borderColor: m.color, backgroundColor: `${m.color}1F` }]}
                  onPress={() => onSelectType(id)}
                  accessibilityRole="button"
                  aria-pressed={on}
                >
                  <AppText style={styles.typeGlyph}>{m.glyph}</AppText>
                  <AppText variant="label" color={on ? m.color : colors.textLo}>{t(`exp.${id}`)}</AppText>
                </Pressable>
              );
            })}
          </View>
          <AppText variant="caption" color={colors.textMute} style={styles.hint}>{t(`exp.${type}_hint`)}</AppText>

          <View style={styles.photoRow}>
            {photoUrls.map((uri, i) => (
              <View key={uri} style={styles.photoBox}>
                <Image source={{ uri }} style={styles.photo} />
                <TouchableOpacity style={styles.photoRemove} onPress={() => setPhotoUrls(photoUrls.filter((_, j) => j !== i))} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('mom.removePhoto', { n: i + 1 })}>
                  <Icon name="close" size={13} color="#fff" />
                </TouchableOpacity>
              </View>
            ))}
            {photoUrls.length < MAX_PHOTOS && (
              <TouchableOpacity style={styles.addPhoto} onPress={addPhoto} disabled={uploading} accessibilityRole="button" accessibilityLabel={t('mom.addPhoto')}>
                {uploading ? <ActivityIndicator accessibilityLabel={t('err.loading')} color={colors.accent} /> : <Icon name="plus" size={26} color={colors.textLo} />}
              </TouchableOpacity>
            )}
          </View>
          <AppText variant="caption" color={colors.textMute} style={styles.hint}>{t('mom.upTo', { n: MAX_PHOTOS })}</AppText>

          <TextInput
            style={[styles.input, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]}
            value={body}
            onChangeText={setBody}
            placeholder={type === 'on_the_way' ? t('mom.phWay') : t('mom.phBody')}
            accessibilityLabel={type === 'on_the_way' ? t('mom.phWay') : t('mom.phBody')}
            placeholderTextColor={colors.textMute}
            multiline
            maxLength={1000}
          />

          {/* The outing this came from, when there is one. Shown rather than merely
              stored: the post carries the association, so the composer should say so
              before it is published, not surprise anyone afterwards. */}
          {tripTitle ? (
            <View style={styles.tripRow}>
              <Icon name="route" size={14} color={colors.accent} />
              <AppText variant="meta" color={colors.textLo} numberOfLines={1} style={styles.tripText}>
                {t('day.fromOuting', { title: tripTitle })}
              </AppText>
            </View>
          ) : null}
          {tripId && tripMeta.data && userId && tripMeta.data.created_by === userId ? (
            tripMeta.data.is_public ? (
              <AppText variant="caption" color={colors.textMute} style={styles.routeNote}>{t('day.routePublic')}</AppText>
            ) : (
              <View style={styles.routeRow}>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodySemi">{t('day.shareRoute')}</AppText>
                  <AppText variant="caption" color={colors.textLo}>{t('day.shareRouteDesc')}</AppText>
                </View>
                <Switch accessibilityLabel={t('day.shareRoute')} value={shareRoute} onValueChange={setShareRoute} trackColor={{ true: colors.accent, false: colors.line }} thumbColor="#fff" />
              </View>
            )
          ) : null}

          {/* The place. Required for the present-tense types, optional otherwise. */}
          <Pressable accessibilityRole="button" style={styles.placeRow} onPress={() => setPickerOpen(true)}>
            <Icon name="pin" size={15} color={place ? colors.accent2 : colors.textMute} />
            <AppText variant="label" color={place ? colors.textHi : colors.textMute} numberOfLines={1} style={styles.placeText}>
              {place ? place.name : meta.requiresPlace ? t('mom.placeReq') : t('mom.placeOpt')}
            </AppText>
            {place ? (
              <Pressable accessibilityRole="button" onPress={() => setPlace(null)} hitSlop={8} accessibilityLabel={t('mom.clearPlace')}>
                <Icon name="close" size={15} color={colors.textLo} />
              </Pressable>
            ) : (
              <Icon name="forward" size={16} color={colors.textMute} />
            )}
          </Pressable>

          {hint ? (
            <View style={[styles.verifyBox, { borderColor: `${meta.color}66` }]}>
              <AppText style={styles.verifyGlyph}>{meta.glyph}</AppText>
              <AppText variant="caption" color={colors.textLo} style={styles.verifyText}>{hint}</AppText>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <Button
            label={needsPlace ? t('mom.pick') : t('mom.share')}
            loading={create.isPending || locating}
            disabled={!hasContent || uploading}
            onPress={submit}
          />
        </View>
      </KeyboardAwareView>

      <VenuePickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        market={market}
        onPick={(v) => { setPlace({ kind: 'venue', id: v.id, name: v.name }); setPickerOpen(false); }}
      />

      <VerifiedCelebration
        visible={!!verifiedResult}
        userId={userId}
        placeName={place?.name ?? null}
        onDone={() => { setVerifiedResult(null); leave(navigation); }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  content: { padding: space.lg },

  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: 12 },
  typeGlyph: { fontSize: 14 },

  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg },
  photoBox: { position: 'relative' },
  photo: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.bgElevated2 },
  photoRemove: { position: 'absolute', top: -6, end: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bgElevated2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  addPhoto: { width: 96, height: 96, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  hint: { marginTop: space.sm },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.md, padding: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, minHeight: 120, textAlignVertical: 'top', marginTop: space.lg },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.base, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 12 },
  tripRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  routeNote: { paddingBottom: space.sm },
  tripText: { flex: 1 },
  placeText: { flex: 1 },
  verifyBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: space.md, borderWidth: 1, borderRadius: radius.md, padding: 12 },
  verifyGlyph: { fontSize: 13, lineHeight: 18 },
  verifyText: { flex: 1, lineHeight: 18 },
  footer: { padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
