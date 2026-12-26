// Right now: "I'm here, I have this much time, what should I do?"
//
// Builds a timed walking route from where you are (or a place, or the city centre)
// through places that will be OPEN when you arrive — from published opening hours read
// on the city's own clock — and lists what's open now around you. One tap walks it in
// Google Maps; signed-in people can keep it as an outing with every stop timed.
//
// Honesty: only venues with parseable hours are used; walking times are straight-line
// with a street allowance and visit lengths are category defaults — the screen says so.
import React, { useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, Pressable, Linking, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { Chip } from '../components/ui/Chip';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { CoverImage } from '../components/ui/CoverImage';
import { ExploreMap } from '../components/discovery/ExploreMap';
import { RouteTimeline, durationText, catText } from '../components/moment/RouteTimeline';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useLocation } from '../providers/LocationProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useMarketClock, useHoursVenues } from '../lib/moment/hooks';
import { buildChain, pickRightNow, momentOf, clockAt, walkingRouteUrl, openFor } from '../lib/moment/moment';
import { MARKET_CENTRES } from '../lib/radar/useRadarScan';
import { CATEGORY_COLORS } from '../lib/categories';
import { errorText } from '../lib/i18n/errors';
import { createGroupTrip, addTripItems } from '../lib/coordination/coordinationRepository';
import { useQueryClient } from '@tanstack/react-query';
import { useTaste } from '../lib/taste/useTaste';
import { TasteNote, ForYouTag } from '../components/taste/TasteNote';

const BUDGETS = [60, 120, 180, 240];
const MOODS = [
  { key: 'eat', cats: ['restaurant'] },
  { key: 'coffee', cats: ['cafe'] },
  { key: 'culture', cats: ['culture', 'tourism'] },
  { key: 'outdoors', cats: ['outdoor'] },
  { key: 'shopping', cats: ['shopping'] },
  { key: 'night', cats: ['nightlife', 'entertainment'] },
  { key: 'wellness', cats: ['wellness', 'sports'] },
];
const CITY = { DZ: 'Algiers', ZW: 'Harare' };
const CITY_L10N = { DZ: { fr: 'Alger', ar: 'الجزائر العاصمة' } };

function ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export default function NowScreen({ navigation, route }) {
  const params = route?.params ?? {};
  const { market } = useMarket();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const { coords, status: locStatus, request } = useLocation();
  const { t, language } = useLocale();
  const { contentW, isDesktop, gutter } = useLayout();
  const qc = useQueryClient();
  const now = useMarketClock(market);
  const pool = useHoursVenues(market);
  const { taste } = useTaste();
  const city = CITY_L10N[market]?.[language] ?? CITY[market] ?? '';

  const [budget, setBudget] = useState(Number(params.budget) || 120);
  const [mood, setMood] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedTrip, setSavedTrip] = useState(null);
  const [saveErr, setSaveErr] = useState(null);

  // Where the route starts: an explicit point (Radar) → a place (its page) → you → centre.
  // A place only anchors the route when it is open now; otherwise the route starts at its door.
  const anchorRow = useMemo(() => (params.anchorId ? (pool.data ?? []).find((v) => v.id === params.anchorId) ?? null : null), [params.anchorId, pool.data]);
  const anchor = anchorRow && openFor(anchorRow.hours, now, 20) ? anchorRow : null;
  const fromParam = params.lat != null && params.lng != null ? { lat: Number(params.lat), lng: Number(params.lng) } : null;
  const centre = MARKET_CENTRES[market] ?? MARKET_CENTRES.DZ;
  const origin = fromParam ?? coords ?? { lat: centre.lat, lng: centre.lng };
  const originKind = anchor ? 'place' : fromParam ? (params.you ? 'you' : 'point') : coords ? 'you' : 'centre';
  const startLabel = anchor ? null
    : originKind === 'point' ? t('now.fromPlace', { place: params.label ?? t('now.start') })
      : originKind === 'you' ? t('now.fromYou') : t('now.fromCentre', { place: city });

  const moodCats = MOODS.find((m) => m.key === mood)?.cats ?? null;
  const chain = useMemo(() => (pool.data ? buildChain({
    anchor, origin: anchor ? null : origin, candidates: anchorRow && !anchor ? pool.data.filter((v) => v.id !== anchorRow.id) : pool.data, now,
    budget: anchor ? budget + 75 : budget, maxStops: 5, maxLegM: 1000, lead: moodCats, taste,
  }) : null), [pool.data, anchor, anchorRow, origin.lat, origin.lng, now, budget, mood, taste]); // eslint-disable-line react-hooks/exhaustive-deps
  const stops = chain?.stops ?? [];
  const newStops = stops.filter((s) => !s.isAnchor);

  const picks = useMemo(() => (pool.data ? pickRightNow(pool.data, { now, origin: coords ?? fromParam, limit: 12, taste }).picks : []), [pool.data, now, coords, fromParam?.lat, fromParam?.lng, taste]); // eslint-disable-line react-hooks/exhaustive-deps

  const mo = momentOf(now);
  const routePts = stops.map((s) => ({ lat: s.item.latitude, lng: s.item.longitude }));
  const mapsUrl = walkingRouteUrl([...(anchor ? [] : [origin]), ...routePts]);
  const open = (it) => navigation.navigate('ListingDetail', { item: it });

  const saveAsOuting = async () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    setSaving(true); setSaveErr(null);
    try {
      const date = ymd(now);
      const trip = await createGroupTrip({ title: t('now.outingTitle', { moment: t(`now.h_${mo.key}`).toLowerCase(), date }), market, startDate: date, endDate: date });
      await addTripItems(trip.id, stops.map((s, i) => ({
        target: { type: 'venue', id: s.item.id }, dayDate: date, sortOrder: i,
        startTime: clockAt(now, s.arriveMin), durationMins: s.leaveMin - s.arriveMin,
      })), userId);
      qc.invalidateQueries({ queryKey: ['trips', userId] });
      setSavedTrip(trip);
    } catch (e) {
      setSaveErr(errorText(e, t));
    } finally { setSaving(false); }
  };

  const header = (
    <View style={styles.head}>
      <Pressable onPress={() => leave(navigation)} accessibilityRole="button" accessibilityLabel={t('ppl.back')} hitSlop={10} style={styles.back}>
        <Icon name="back" size={24} color={colors.textHi} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <View style={styles.clockRow}>
          <View style={styles.liveDot} />
          <AppText variant="label" color={colors.textLo} accessibilityLabel={t('now.a11yClock', { time: clockAt(now) })}>{clockAt(now)} · {city}</AppText>
        </View>
        <AppText variant="display" accessibilityRole="header" style={styles.h1}>{t('now.screenTitle')}</AppText>
        <AppText variant="body" color={colors.textLo}>{t('now.screenSub')}</AppText>
      </View>
    </View>
  );

  const controls = (
    <View style={styles.controls}>
      <AppText variant="meta" color={colors.textLo} style={styles.ctlLabel}>{t('now.howLong')}</AppText>
      <View style={styles.chips}>
        {BUDGETS.map((b) => <Chip key={b} label={t('now.hours', { n: b / 60 })} selected={budget === b} onPress={() => setBudget(b)} />)}
      </View>
      <AppText variant="meta" color={colors.textLo} style={styles.ctlLabel}>{t('now.mood')}</AppText>
      <View style={styles.chips}>
        <Chip label={t('now.any')} selected={!mood} onPress={() => setMood(null)} />
        {MOODS.map((m) => <Chip key={m.key} label={t(`now.m_${m.key}`)} selected={mood === m.key} onPress={() => setMood(m.key)} />)}
      </View>
      <TasteNote style={styles.tasteNote} />
      {originKind === 'centre' && !anchor ? (
        <View style={styles.locBox}>
          <Icon name="pin" size={16} color={colors.accent2} />
          <View style={{ flex: 1 }}>
            <AppText variant="label" color={colors.textHi}>{locStatus === 'denied' ? t('now.locationDenied') : t('now.locationWhy')}</AppText>
          </View>
          {locStatus !== 'denied' ? <Button label={t('now.useMyLocation')} variant="secondary" full={false} onPress={request} style={styles.locBtn} /> : null}
        </View>
      ) : null}
    </View>
  );

  let routeBody;
  if (pool.isLoading) {
    routeBody = <View style={styles.state}><ActivityIndicator color={colors.accent} accessibilityLabel={t('now.loading')} /><AppText variant="meta" color={colors.textLo}>{t('now.loading')}</AppText></View>;
  } else if (pool.isError) {
    routeBody = <View style={styles.state}><AppText variant="body" color={colors.textLo}>{t('now.error')}</AppText><Button label={t('now.retry')} variant="secondary" full={false} onPress={() => pool.refetch()} /></View>;
  } else if (!newStops.length) {
    routeBody = <View style={styles.state}><AppText variant="body" color={colors.textLo}>{t('now.routeEmpty')}</AppText></View>;
  } else {
    routeBody = (
      <>
        {anchorRow && !anchor ? <AppText variant="meta" color={colors.textLo} style={styles.note}>{t('now.closedHere', { place: anchorRow.title })}</AppText> : null}
        <RouteTimeline stops={stops} now={now} startLabel={startLabel} onPressItem={open} />
        <View style={[styles.actions, isDesktop && styles.actionsRow]}>
          {mapsUrl ? <Button label={t('now.walkInMaps')} onPress={() => Linking.openURL(mapsUrl)} full={!isDesktop} /> : null}
          {savedTrip ? (
            <Button label={t('now.savedOuting')} variant="secondary" full={!isDesktop} onPress={() => navigation.navigate('TripWorkspace', { tripId: savedTrip.id, title: savedTrip.title, myRole: 'owner' })} />
          ) : (
            <Button label={userId ? t('now.saveOuting') : t('now.signInToSave')} variant="secondary" loading={saving} full={!isDesktop} onPress={saveAsOuting} />
          )}
        </View>
        {saveErr ? <AppText variant="label" color={colors.danger} accessibilityRole="alert" style={styles.note}>{saveErr}</AppText> : null}
        <AppText variant="caption" color={colors.textMute} style={styles.note}>{t('now.estimates')}</AppText>
      </>
    );
  }

  const routeEl = (
    <View style={styles.section}>
      <AppText variant="title" accessibilityRole="header">{t('now.routeTitle', { h: durationText(budget, t) })}</AppText>
      {routeBody}
    </View>
  );

  const cols = isDesktop ? (contentW >= 1400 ? 3 : 2) : 2;
  const openNowEl = picks.length ? (
    <View style={styles.section}>
      <AppText variant="title" accessibilityRole="header">{coords ? t('now.openNowNear') : t('now.openNowIn', { city })}</AppText>
      <AppText variant="meta" color={colors.textLo} style={styles.sub}>{t(`now.h_${mo.key}`)}</AppText>
      <View style={styles.grid}>
        {picks.map((p) => (
          <Pressable key={p.item.id} onPress={() => open(p.item)} accessibilityRole="button"
            accessibilityLabel={`${p.item.title}, ${catText(p.item.category, t)}, ${p.closesAt ? t('now.openUntil', { time: p.closesAt }) : t('now.openAllDay')}${p.forYou ? `, ${t('taste.tagA11y')}` : ''}`}
            style={({ pressed }) => [styles.tile, { width: `${100 / cols}%` }, pressed && { opacity: 0.85 }]}>
            <View style={styles.tileInner}>
              <CoverImage uri={p.item.imageUrl} style={styles.tileImg} fallbackColor={CATEGORY_COLORS[p.item.category] ?? CATEGORY_COLORS.other} />
              <View style={styles.tileText}>
                {p.forYou ? <ForYouTag /> : null}
                <AppText variant="bodySemi" numberOfLines={1}>{p.item.title}</AppText>
                <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{catText(p.item.category, t)}{p.walk ? ` · ${t('now.walk', { n: p.walk })}` : ''}</AppText>
                <AppText variant="label" color={colors.success} numberOfLines={1}>{p.closesAt ? t('now.openUntil', { time: p.closesAt }) : t('now.openAllDay')}</AppText>
              </View>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  ) : null;

  if (isDesktop) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <View style={[styles.desk, { paddingHorizontal: gutter - space.base }]}>
          <ScrollView style={styles.deskLeft} contentContainerStyle={styles.deskLeftInner}>
            {header}{controls}{routeEl}
          </ScrollView>
          <ScrollView style={styles.deskRight} contentContainerStyle={{ paddingBottom: space.huge }}>
            <View style={styles.mapBox}>
              <ExploreMap items={stops.map((s) => s.item)} center={anchor ? null : origin} radiusM={1000} route={routePts} onOpenItem={open} />
            </View>
            {openNowEl}
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.mobile, { paddingHorizontal: gutter }]}>
        {header}{controls}{routeEl}{openNowEl}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  mobile: { paddingBottom: 120 },
  head: { flexDirection: 'row', gap: space.sm, paddingTop: space.base },
  back: { paddingTop: 2, width: 28 },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 1, backgroundColor: colors.mark, borderWidth: 1, borderColor: colors.accent },
  h1: { marginBottom: 6 },
  controls: { marginTop: space.lg },
  ctlLabel: { marginTop: space.md, marginBottom: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tasteNote: { marginTop: space.md },
  locBox: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, marginTop: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  locBtn: { paddingVertical: 8 },
  section: { marginTop: space.xl },
  sub: { marginTop: 2 },
  state: { paddingVertical: space.xl, alignItems: 'flex-start', gap: space.md },
  note: { marginTop: space.md },
  actions: { marginTop: space.lg, gap: space.sm },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.sm, marginHorizontal: -space.xs },
  tile: { padding: space.xs },
  tileInner: { backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  tileImg: { width: '100%', height: 110 },
  tileText: { padding: space.sm, gap: 2 },
  desk: { flex: 1, flexDirection: 'row', gap: space.xl },
  deskLeft: { flex: 5, maxWidth: 560 },
  deskLeftInner: { paddingBottom: space.huge },
  deskRight: { flex: 6 },
  mapBox: { height: 420, borderRadius: radius.sm, overflow: 'hidden', marginTop: space.base, borderWidth: 1, borderColor: colors.line },
});
