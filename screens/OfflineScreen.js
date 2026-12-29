// Available offline: what's kept on this device for when the signal drops, how fresh
// it is, and the plans themselves — readable with no connection at all.
//
// Honesty: every count is from the last download's own record; progress shows the real
// step and count ("Saving outings… 2 of 3"), never a percentage; age is always shown and
// past three days the screen says plainly that details may have changed.
import { streetAddress } from '../lib/format';
import React, { useCallback, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, Pressable, Linking, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOnline } from '../lib/offline/useOnline';
import { useFocusEffect } from '@react-navigation/native';
import { AppText, TEXT_END, colors, space, radius, useLayout } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { CoverImage } from '../components/ui/CoverImage';
import { useSession } from '../providers/SessionProvider';
import { errorText } from '../lib/i18n/errors';
import { useLocale } from '../providers/LocaleProvider';
import { readSnapshot } from '../lib/offline/offlinePack';
import { downloadPack, removePack, readPack, isUpcomingTrip, storageEstimate, PHOTO_CAP } from '../lib/offline/download';
import { agoText } from '../components/offline/OfflineBanner';
import { catText } from '../components/moment/RouteTimeline';
import { intlLocale } from '../lib/i18n/intl';
import { CATEGORY_COLORS } from '../lib/categories';

const STALE_DAYS = 3;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];


const mapsUrl = (p) => (p.googleMapsUrl ? p.googleMapsUrl
  : (p.lat ?? p.latitude) != null ? `https://www.google.com/maps/search/?api=1&query=${p.lat ?? p.latitude},${p.lng ?? p.longitude}` : null);

function dateText(ymd) {
  if (!ymd) return null;
  try { return new Date(`${ymd}T12:00:00`).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' }); } catch { return ymd; }
}

export default function OfflineScreen({ navigation }) {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const uid = userId ?? 'guest';
  const { t, isRTL } = useLocale();
  const { isDesktop, gutter } = useLayout();
  const online = useOnline();

  const [pack, setPack] = useState(null);
  const [places, setPlaces] = useState({ favorite: [], wishlist: [] });
  const [outings, setOutings] = useState([]);
  const [busy, setBusy] = useState(null);     // { step, done, total } while downloading
  const [msg, setMsg] = useState(null);
  const [est, setEst] = useState(null);

  const load = useCallback(async () => {
    const p = await readPack(uid);
    setPack(p);
    const [fav, wish, trips] = await Promise.all([readSnapshot(uid, 'saved.favorite'), readSnapshot(uid, 'saved.wishlist'), readSnapshot(uid, 'trips')]);
    setPlaces({ favorite: fav?.data ?? [], wishlist: wish?.data ?? [] });
    const up = (trips?.data ?? []).filter((tr) => isUpcomingTrip(tr));
    const its = (await Promise.all(up.map((tr) => readSnapshot(uid, `trip.${tr.id}`)))).map((s) => s?.data).filter((d) => d?.trip);
    setOutings(its);
    setEst(await storageEstimate());
  }, [uid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const run = async () => {
    if (!online) { setMsg(t('off.needOnline')); return; }
    setMsg(null); setBusy({ step: 'places', done: 0, total: 2 });
    try {
      await downloadPack({ userId, onStep: setBusy });
      await load();
    } catch (e) {
      setMsg(t('off.failed', { msg: errorText(e, t) }));
    } finally { setBusy(null); }
  };
  const remove = async () => {
    await removePack(userId);
    await load();
    setMsg(t('off.removed'));
  };

  const ageDays = pack ? (Date.now() - new Date(pack.savedAt).getTime()) / 864e5 : 0;
  const stale = !!pack && ageDays > STALE_DAYS;
  const isWeb = Platform.OS === 'web';
  const lines = pack ? [
    { key: 'places', label: t('off.line_places'), value: String(pack.places), ok: true },
    { key: 'outings', label: t('off.line_outings'), value: pack.signedIn ? String(pack.outings) : t('off.outingsGuest'), ok: pack.signedIn, onPress: pack.signedIn ? null : () => navigation.navigate('SignIn') },
    { key: 'photos', label: t('off.line_photos'), value: isWeb ? t('off.photosOf', { n: pack.photos, total: pack.photosWanted }) : '—', ok: isWeb && pack.photos > 0 },
    { key: 'app', label: t('off.line_app'), value: isWeb ? t('off.ready') : '—', ok: isWeb },
  ] : [];

  const back = (
    <Pressable onPress={() => leave(navigation)} accessibilityRole="button" accessibilityLabel={t('off.back')} hitSlop={10} style={styles.back}>
      <Icon name="back" size={22} color={colors.textLo} />
    </Pressable>
  );

  const panel = (
    <View style={styles.panel}>
      {back}
      <AppText variant="display" accessibilityRole="header" style={styles.h1}>{t('off.title')}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.sub}>{t('off.sub')}</AppText>

      <View role="status" aria-live="polite" style={styles.fresh}>
        {pack ? (
          <>
            <AppText variant="bodySemi" color={stale ? colors.star : colors.textHi}>{t('off.savedAgo', { ago: agoText(pack.savedAt, t) })}</AppText>
            <AppText variant="meta" color={colors.textLo}>{stale ? t('off.stale') : t('off.fresh')}</AppText>
          </>
        ) : <AppText variant="bodySemi" color={colors.textHi}>{t('off.none')}</AppText>}
      </View>

      {pack ? (
        <View style={styles.list}>
          {lines.map((l) => {
            const Row = l.onPress ? Pressable : View;
            return (
              <Row key={l.key} style={styles.line} onPress={l.onPress ?? undefined} accessibilityRole={l.onPress ? 'link' : undefined}>
                <View style={[styles.tick, l.ok ? styles.tickOn : null]}>
                  {l.ok ? <Icon name="check" size={14} color={colors.onAccent ?? '#fff'} /> : null}
                </View>
                <AppText variant="body" style={styles.lineLabel}>{l.label}</AppText>
                <AppText variant="bodySemi" color={l.onPress ? colors.accent : colors.textHi} style={styles.lineValue}>{l.value}</AppText>
              </Row>
            );
          })}
          <AppText variant="caption" color={colors.textMute} style={styles.note}>{isWeb ? t('off.photosNote', { cap: PHOTO_CAP }) : t('off.photosNative')}</AppText>
        </View>
      ) : null}

      <Button
        label={busy ? t(`off.step_${busy.step}`, { done: busy.done, total: busy.total }) : pack ? t('off.update') : t('off.download')}
        onPress={run} loading={!!busy} disabled={!!busy} style={styles.cta}
      />
      {/* The button turns into a spinner while it works, so the real step is written out. */}
      {busy ? <AppText variant="meta" color={colors.textLo} role="status" style={styles.msg}>{t(`off.step_${busy.step}`, { done: busy.done, total: busy.total })}</AppText> : null}
      {pack && !busy ? (
        <Pressable onPress={remove} accessibilityRole="button" style={styles.remove} hitSlop={6}>
          <AppText variant="label" color={colors.danger}>{t('off.remove')}</AppText>
        </Pressable>
      ) : null}
      {msg ? <AppText variant="meta" color={colors.textLo} role="alert" style={styles.msg}>{msg}</AppText> : null}
      {est?.usage ? <AppText variant="caption" color={colors.textMute} style={styles.msg}>{t('off.storage', { mb: (est.usage / 1048576).toFixed(1) })}</AppText> : null}
    </View>
  );

  const today = DAYS[new Date().getDay()];
  const placeRow = (p) => {
    const tel = p.contactPhone ? `tel:${String(p.contactPhone).replace(/\s+/g, '')}` : null;
    const dir = mapsUrl(p);
    const hours = p.hours && typeof p.hours === 'object' ? p.hours[today] : null;
    return (
      <View key={`${p.kind}-${p.id}`} style={styles.place}>
        <Pressable onPress={() => navigation.navigate('ListingDetail', { item: p })} accessibilityRole="button" style={styles.placeMain}>
          <CoverImage uri={p.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[p.category] ?? CATEGORY_COLORS.other} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="bodySemi" numberOfLines={1}>{p.title}</AppText>
            <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{[catText(p.category, t), streetAddress(p.address)].filter(Boolean).join(' · ')}</AppText>
            {hours ? <AppText variant="meta" color={colors.textMute} numberOfLines={1}>{t('off.hoursToday', { hours })}</AppText> : null}
          </View>
        </Pressable>
        <View style={styles.acts}>
          {tel ? <Pressable onPress={() => Linking.openURL(tel)} accessibilityRole="link" accessibilityLabel={t('off.callA11y', { name: p.title })} style={styles.act}><Icon name="phone" size={16} color={colors.accent} /><AppText variant="label" color={colors.accent}>{t('off.call')}</AppText></Pressable> : null}
          {dir ? <Pressable onPress={() => Linking.openURL(dir)} accessibilityRole="link" accessibilityLabel={t('off.directionsA11y', { name: p.title })} style={styles.act}><Icon name="directions" size={16} color={colors.accent} /><AppText variant="label" color={colors.accent}>{t('off.directions')}</AppText></Pressable> : null}
        </View>
      </View>
    );
  };

  const outingBlock = (it) => {
    const tr = it.trip;
    const items = it.items ?? [];
    return (
      <View key={tr.id} style={styles.outing}>
        <Pressable onPress={() => navigation.navigate('TripWorkspace', { tripId: tr.id, title: tr.title })} accessibilityRole="button">
          <AppText variant="heading">{tr.title}</AppText>
          <AppText variant="meta" color={colors.textLo}>{[dateText(tr.startDate) ?? t('off.undated'), t('off.stops', { n: items.length })].join(' · ')}</AppText>
        </Pressable>
        <View style={styles.stops}>
          {items.map((s) => {
            const dir = mapsUrl(s);
            return (
              <View key={s.id} style={styles.stop}>
                <AppText variant="label" color={s.startTime ? colors.accent2 : colors.textMute} style={styles.stopTime}>{s.startTime ? s.startTime.slice(0, 5) : t('off.untimed')}</AppText>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="bodySemi" numberOfLines={1}>{s.title}</AppText>
                  {s.address ? <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{streetAddress(s.address)}</AppText> : null}
                </View>
                {dir ? <Pressable onPress={() => Linking.openURL(dir)} accessibilityRole="link" accessibilityLabel={t('off.directionsA11y', { name: s.title })} hitSlop={6} style={styles.iconAct}><Icon name="directions" size={18} color={colors.accent} /></Pressable> : null}
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const hasContent = outings.length || places.favorite.length || places.wishlist.length;
  const contents = hasContent ? (
    <View style={styles.contents}>
      <AppText variant="title" accessibilityRole="header" style={styles.h2}>{t('off.onDevice')}</AppText>
      {outings.length ? <><AppText variant="meta" color={colors.textMute} style={styles.group}>{t('off.line_outings')}</AppText>{outings.map(outingBlock)}</> : null}
      {places.favorite.length ? <><AppText variant="meta" color={colors.textMute} style={styles.group}>{t('off.favorites')}</AppText>{places.favorite.map(placeRow)}</> : null}
      {places.wishlist.length ? <><AppText variant="meta" color={colors.textMute} style={styles.group}>{t('off.wishlist')}</AppText>{places.wishlist.map(placeRow)}</> : null}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {isDesktop ? (
        <View style={[styles.desk, { paddingHorizontal: gutter }]}>
          <ScrollView style={styles.deskLeft} contentContainerStyle={{ paddingBottom: space.huge }}>{panel}</ScrollView>
          <ScrollView style={styles.deskRight} contentContainerStyle={{ paddingBottom: space.huge }}>{contents}</ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.base, paddingBottom: space.huge }}>{panel}{contents}</ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  desk: { flex: 1, flexDirection: 'row', gap: space.xl, maxWidth: 1280, width: '100%', alignSelf: 'center' },
  deskLeft: { width: 400, flexGrow: 0, flexShrink: 0 },
  deskRight: { flex: 1, paddingTop: space.xl },
  panel: { paddingTop: space.sm, maxWidth: 520 },
  back: { width: 44, height: 44, justifyContent: 'center', marginBottom: space.xs },
  h1: { marginBottom: space.xs },
  sub: { marginBottom: space.lg, maxWidth: 440 },
  fresh: { gap: 2, marginBottom: space.lg },
  list: { borderTopWidth: 1, borderColor: colors.line, marginBottom: space.lg },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderColor: colors.line, minHeight: 48 },
  tick: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.textMute, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.success, borderColor: colors.success },
  lineLabel: { flex: 1 },
  lineValue: { textAlign: TEXT_END, flexShrink: 1 },
  note: { marginTop: space.sm },
  cta: { alignSelf: 'stretch' },
  remove: { alignSelf: 'flex-start', paddingVertical: space.md, minHeight: 44, justifyContent: 'center' },
  msg: { marginTop: space.sm },
  contents: { marginTop: space.xl },
  h2: { marginBottom: space.sm },
  group: { marginTop: space.lg, marginBottom: space.sm },
  outing: { backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.base, marginBottom: space.md, gap: space.sm },
  stops: { gap: space.sm, borderTopWidth: 1, borderColor: colors.line, paddingTop: space.sm },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stopTime: { width: 64 },
  iconAct: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  place: { paddingVertical: space.md, borderBottomWidth: 1, borderColor: colors.line, gap: space.sm },
  placeMain: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden' },
  acts: { flexDirection: 'row', gap: space.lg, paddingStart: 64 + space.md },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
});
