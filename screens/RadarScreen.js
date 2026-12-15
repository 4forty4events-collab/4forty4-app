import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, Switch, Linking, Platform, useWindowDimensions, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { RadarScope } from '../components/radar/RadarScope';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useRadarScan, MARKET_CENTRES } from '../lib/radar/useRadarScan';
import { useRadarAlertsSetting } from '../lib/radar/useRadarAlerts';
import { RADIUS_OPTIONS, laneResults, categoriesIn, ageLabel } from '../lib/radar/radarModel';
import { CATEGORY_COLORS } from '../lib/categories';
import { formatDistance } from '../lib/geo';
import { useUpdateSettings } from '../lib/profile/hooks';
import * as Location from 'expo-location';
import { useLocale } from '../providers/LocaleProvider';

// Radar: what's around you right now, from sources we can name. The scope plots real
// results by bearing + distance; the lanes rank them by what matters when you're
// standing somewhere (on now → standouts → open now → everything else). Every row says
// where its facts come from and how old they are.

const WIDE = 960;

function catLabel(id) {
  if (!id) return 'Other';
  return id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ');
}

export default function RadarScreen({ navigation }) {
  const { contentW: width } = useLayout();
  const wide = width >= WIDE;
  const { market } = useMarket();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const updateSettings = useUpdateSettings(userId);
  const alerts = useRadarAlertsSetting();

  const [radiusM, setRadiusM] = useState(1000);
  const [category, setCategory] = useState('all');
  const [selectedKey, setSelectedKey] = useState(null);
  const { origin, locationState, catalog, osm, results, scan } = useRadarScan();

  // The button is busy only for the fast part (location + Purday listings); the slower
  // OpenStreetMap top-up shows in the scope sweep and the source line instead.
  const busy = catalog.status === 'loading' || locationState === 'asking';
  const scanning = busy || osm.status === 'loading';
  const twoCol = width >= 1280;

  const { t } = useLocale();
  // Ask for location only when it's needed and the reason is on screen. If it's already
  // allowed (or permanently refused, which shows its own notice) scan straight away;
  // otherwise show the primer and let the person choose.
  const [needsAsk, setNeedsAsk] = useState(false);
  useEffect(() => {
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then((p) => {
        if (cancelled) return;
        if (p.status === 'granted' || (p.status === 'denied' && p.canAskAgain === false)) scan({ radiusM });
        else setNeedsAsk(true);
      })
      .catch(() => { if (!cancelled) setNeedsAsk(true); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rescan = useCallback((opts = {}) => {
    scan({ radiusM: opts.radiusM ?? radiusM, from: opts.from ?? (origin && !origin.isDevice ? origin : null), forceOsm: !!opts.forceOsm });
  }, [scan, radiusM, origin]);

  const pickRadius = (r) => { setRadiusM(r); setSelectedKey(null); rescan({ radiusM: r }); };
  const useCentre = () => {
    const c = MARKET_CENTRES[market] ?? MARKET_CENTRES.DZ;
    scan({ radiusM, from: { lat: c.lat, lng: c.lng, accuracy: null, label: c.label, isDevice: false } });
  };

  const cats = useMemo(() => categoriesIn(results), [results]);
  const lanes = useMemo(() => laneResults(results, { category }), [results, category]);
  const shown = useMemo(() => (category === 'all' ? results : results.filter((r) => r.category === category)), [results, category]);
  const selected = selectedKey ? results.find((r) => r.key === selectedKey) : null;

  const open = useCallback((r) => {
    if (r.origin === 'catalog') {
      navigation.navigate('ListingDetail', { id: r.kind === 'event' ? r.id : r.id, kind: r.kind === 'event' ? 'event' : 'venue' });
      return;
    }
    const q = encodeURIComponent(r.name);
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?q=${q}&ll=${r.lat},${r.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`;
    Linking.openURL(url).catch(() => {});
  }, [navigation]);

  const toggleAlerts = async (on) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    await alerts.setEnabled(on);
    if (on) updateSettings.mutate({ notifyRadar: true });
  };

  const scopeSize = wide ? 380 : Math.min(width - space.base * 2, 340);

  // ---- status lines (where the results came from, how current) --------------------
  const catalogLine = catalog.status === 'loading' ? 'Purday listings: scanning…'
    : catalog.status === 'error' ? `Purday listings: couldn't load (${catalog.error})`
    : catalog.status === 'ok' ? `Purday listings: ${catalog.rows.length >= 100 ? '100+ (best and nearest shown)' : catalog.rows.length} within ${formatDistance(radiusM)}`
    : null;
  const osmLine = (() => {
    switch (osm.status) {
      case 'loading': return osm.progress?.total > 1
        ? `OpenStreetMap: fetching… ${osm.progress.done} of ${osm.progress.total} areas`
        : 'OpenStreetMap: fetching…';
      case 'live': return `OpenStreetMap: ${osm.items.length} more · fetched now`;
      case 'cached': return `OpenStreetMap: ${osm.items.length} more · saved on this device ${ageLabel(osm.fetchedAt)}`;
      case 'partial': return `OpenStreetMap: ${osm.items.length} more · part of the area only (saved ${ageLabel(osm.fetchedAt)})`;
      case 'rate_limited': return 'OpenStreetMap: wait a few seconds before rescanning';
      case 'unavailable': return 'OpenStreetMap: busy right now, so only Purday listings are shown. Try Scan again later.';
      default: return null;
    }
  })();

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
        <AppText variant="title" color={colors.textHi}>‹</AppText>
      </Pressable>
      <View style={{ flex: 1 }}>
        <AppText variant="title">Radar</AppText>
        <AppText variant="label" color={colors.textLo} numberOfLines={1}>
          {origin ? `${origin.label}${origin.accuracy ? ` · ±${Math.round(origin.accuracy)} m` : ''}` : 'What’s around you right now'}
          {catalog.at ? ` · scanned ${ageLabel(catalog.at)}` : ''}
        </AppText>
      </View>
      <Pressable
        onPress={() => rescan({ forceOsm: true })}
        disabled={busy}
        style={[styles.scanBtn, busy && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel="Scan again"
      >
        {busy ? <ActivityIndicator accessibilityLabel="Loading" size="small" color={colors.onAccent} /> : <Icon name="search" size={16} color={colors.onAccent} />}
        <AppText variant="label" color={colors.onAccent}>{busy ? 'Scanning' : 'Scan again'}</AppText>
      </Pressable>
    </View>
  );

  const centreName = t(`radar.centre${market === 'ZW' ? 'ZW' : 'DZ'}`);
  const primer = needsAsk && !origin && locationState === 'idle' ? (
    <View style={styles.primer} accessibilityRole="region" aria-label={t('radar.primerTitle')}>
      <AppText variant="heading">{t('radar.primerTitle')}</AppText>
      <AppText variant="body" color={colors.textLo}>{t('radar.primerBody')}</AppText>
      <View style={styles.row}>
        <Pressable onPress={() => { setNeedsAsk(false); scan({ radiusM }); }} accessibilityRole="button" style={({ hovered, pressed }) => [styles.primerBtn, (hovered || pressed) && { backgroundColor: colors.accentPress }]}>
          <Icon name="radar" size={16} color={colors.onAccent} />
          <AppText variant="bodySemi" color={colors.onAccent}>{t('radar.useMyLocation')}</AppText>
        </Pressable>
        <Pressable onPress={() => { setNeedsAsk(false); useCentre(); }} accessibilityRole="button" style={styles.ghostBtn}>
          <AppText variant="label" color={colors.accent2}>{t('radar.scanCentre', { place: centreName })}</AppText>
        </Pressable>
      </View>
    </View>
  ) : null;

  const locationNotice = primer ?? ((locationState === 'denied' || locationState === 'unavailable') && !origin ? (
    <View style={styles.notice}>
      <AppText variant="bodySemi">{locationState === 'denied' ? 'Location is off for Purday' : 'Couldn’t get your location'}</AppText>
      <AppText variant="label" color={colors.textLo}>
        Radar needs to know where you are to show what’s near you. Your position is used for the scan and isn’t shown to anyone.
      </AppText>
      <View style={styles.row}>
        <Pressable style={styles.ghostBtn} onPress={() => rescan()} accessibilityRole="button"><AppText variant="label" color={colors.accent2}>Try again</AppText></Pressable>
        <Pressable style={styles.ghostBtn} onPress={useCentre} accessibilityRole="button">
          <AppText variant="label" color={colors.accent2}>Scan {(MARKET_CENTRES[market] ?? MARKET_CENTRES.DZ).label} instead</AppText>
        </Pressable>
      </View>
    </View>
  ) : null);

  const controls = (
    <View style={{ gap: space.sm }}>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Scan radius">
        {RADIUS_OPTIONS.map((r) => (
          <Pressable key={r} onPress={() => pickRadius(r)} style={[styles.chip, r === radiusM && styles.chipOn]} accessibilityRole="radio" aria-checked={r === radiusM}>
            <AppText variant="label" color={r === radiusM ? colors.onAccent : colors.textHi}>{formatDistance(r)}</AppText>
          </Pressable>
        ))}
      </View>
      {cats.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[{ id: 'all', n: results.length }, ...cats].map((c) => (
            <Pressable key={c.id} onPress={() => setCategory(c.id)} style={[styles.chip, c.id === category && styles.chipOn]} accessibilityRole="button" aria-pressed={c.id === category}>
              <AppText variant="label" color={c.id === category ? colors.onAccent : colors.textHi}>{c.id === 'all' ? 'Everything' : catLabel(c.id)} · {c.n}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const sources = (
    <View style={styles.sources}>
      {catalogLine ? <AppText variant="caption" color={catalog.status === 'error' ? colors.danger : colors.textLo}>{catalogLine}</AppText> : null}
      {osmLine ? <AppText variant="caption" color={osm.status === 'unavailable' ? colors.danger : colors.textLo}>{osmLine}</AppText> : null}
      {osm.items.length || osm.status === 'live' || osm.status === 'cached' ? (
        <Pressable onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})} accessibilityRole="link">
          <AppText variant="caption" color={colors.textMute}>OpenStreetMap data © OpenStreetMap contributors (ODbL). Fetched by your device for this ~1 km area.</AppText>
        </Pressable>
      ) : null}
    </View>
  );

  const alertsCard = (
    <View style={styles.alerts}>
      <View style={{ flex: 1 }}>
        <AppText variant="bodySemi">Radar alerts</AppText>
        <AppText variant="label" color={colors.textLo}>
          {userId
            ? 'While Purday is open, get a heads-up when you pass a standout place or an event about to start (at most once a day per place).'
            : 'Sign in to get a heads-up when you pass a standout place.'}
        </AppText>
      </View>
      <Switch
        value={!!userId && alerts.enabled}
        onValueChange={toggleAlerts}
        accessibilityLabel="Radar alerts"
        trackColor={{ true: colors.accent, false: colors.line }}
      />
    </View>
  );

  const resultRow = (r) => {
    const dot = r.origin === 'osm' ? colors.textLo : (CATEGORY_COLORS[r.category] ?? CATEGORY_COLORS.other);
    const meta = [r.distanceText, r.walkMins ? `${r.walkMins} min walk` : null].filter(Boolean).join(' · ');
    const status = r.timing?.text ?? r.open?.text ?? null;
    const statusColor = r.timing?.live || r.open?.open ? colors.success : r.open && r.open.known && !r.open.open ? colors.textMute : colors.textLo;
    return (
      <Pressable
        key={r.key}
        onPress={() => open(r)}
        onHoverIn={() => setSelectedKey(r.key)}
        style={({ pressed, hovered }) => [styles.result, twoCol && styles.resultHalf, (pressed || hovered || r.key === selectedKey) && styles.resultOn]}
        accessibilityRole="button"
        accessibilityLabel={`${r.name}. ${meta}. ${status ?? ''}`}
      >
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodySemi" numberOfLines={1}>{r.name}</AppText>
          <AppText variant="label" color={colors.textLo} numberOfLines={1}>
            {catLabel(r.category)}{r.kind === 'event' && r.venueName ? ` · at ${r.venueName}` : ''}{meta ? ` · ${meta}` : ''}
          </AppText>
          {status ? <AppText variant="label" color={statusColor}>{status}</AppText> : null}
          <AppText variant="caption" color={colors.textMute} numberOfLines={1}>
            {r.sourceInfo.text}
            {r.rating ? ` · ★ ${Number(r.rating).toFixed(1)}${r.reviewCount ? ` (${r.reviewCount})` : ''}` : ''}
            {r.recentPosts ? ` · ${r.recentPosts} moment${r.recentPosts === 1 ? '' : 's'} here in the last 3 h` : ''}
          </AppText>
        </View>
        {r.origin === 'osm' ? <Icon name="directions" size={16} color={colors.textMute} /> : <AppText variant="bodySemi" color={colors.textMute}>›</AppText>}
      </Pressable>
    );
  };

  const noResults = catalog.status === 'ok' && osm.status !== 'loading' && shown.length === 0;

  const list = (
    <View style={{ gap: space.lg }}>
      {origin && catalog.status === 'ok' ? (
        <Pressable
          onPress={() => navigation.navigate('Now', { lat: origin.lat, lng: origin.lng, label: origin.label, ...(origin.isDevice ? { you: 1 } : {}) })}
          accessibilityRole="button"
          style={({ pressed, hovered }) => [styles.planCard, (pressed || hovered) && styles.resultOn]}
        >
          <Icon name="clock" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodySemi">{t('now.radarPlan')}</AppText>
            <AppText variant="label" color={colors.textLo}>{t('now.radarPlanSub')}</AppText>
          </View>
          <AppText variant="bodySemi" color={colors.accent}>→</AppText>
        </Pressable>
      ) : null}
      {noResults ? (
        <View style={styles.notice}>
          <AppText variant="bodySemi">Nothing found within {formatDistance(radiusM)}</AppText>
          <AppText variant="label" color={colors.textLo}>
            {osm.status === 'unavailable'
              ? 'Purday has no listings here yet and OpenStreetMap couldn’t be reached, so this may not be the whole picture.'
              : 'Neither Purday’s listings nor OpenStreetMap have places here that match.'}
          </AppText>
          {radiusM < 5000 ? (
            <Pressable style={styles.ghostBtn} onPress={() => pickRadius(RADIUS_OPTIONS[RADIUS_OPTIONS.indexOf(radiusM) + 1] ?? 5000)} accessibilityRole="button">
              <AppText variant="label" color={colors.accent2}>Widen the scan</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {lanes.map((lane) => (
        <View key={lane.id} style={{ gap: space.xs }}>
          <AppText variant="caption" color={colors.textMute} style={styles.laneTitle}>{lane.title.toUpperCase()} · {lane.items.length}</AppText>
          <View style={twoCol ? styles.grid : null}>
            {lane.items.slice(0, lane.id === 'osm' || lane.id === 'around' ? 26 : 12).map(resultRow)}
          </View>
        </View>
      ))}
    </View>
  );

  const selectedCard = selected ? (
    <Pressable onPress={() => open(selected)} style={styles.selected} accessibilityRole="button">
      <AppText variant="bodySemi" numberOfLines={1}>{selected.name}</AppText>
      <AppText variant="label" color={colors.textLo}>
        {catLabel(selected.category)} · {selected.distanceText}{selected.walkMins ? ` · ${selected.walkMins} min walk` : ''}
      </AppText>
      <AppText variant="caption" color={colors.textMute}>{selected.sourceInfo.text}</AppText>
    </Pressable>
  ) : null;

  const scopeBlock = (
    <View style={{ gap: space.md }}>
      <RadarScope size={scopeSize} radiusM={radiusM} results={shown} scanning={scanning} selectedKey={selectedKey} onSelect={(r) => setSelectedKey(r.key)} />
      {selectedCard}
      {sources}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {header}
      {wide ? (
        <View style={styles.wideRow}>
          <ScrollView style={styles.wideLeft} contentContainerStyle={{ gap: space.lg, padding: space.base }}>
            {locationNotice}
            {scopeBlock}
            {controls}
            {alertsCard}
          </ScrollView>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.base, paddingBottom: space.huge }}>
            {list}
          </ScrollView>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.base, gap: space.lg, paddingBottom: space.huge }}>
          {locationNotice}
          {controls}
          {scopeBlock}
          {list}
          {alertsCard}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  planCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(232,137,74,0.45)', backgroundColor: 'rgba(232,137,74,0.07)' },
  primer: { gap: space.sm, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bgElevated },
  primerBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: space.base, borderRadius: radius.pill, backgroundColor: colors.accent },
  container: { flex: 1, backgroundColor: colors.bgBase },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  scanBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, paddingHorizontal: 14, minHeight: 40, borderRadius: radius.pill },
  wideRow: { flex: 1, flexDirection: 'row' },
  wideLeft: { width: 420, flexGrow: 0, borderRightWidth: 1, borderRightColor: colors.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  sources: { gap: 4 },
  notice: { gap: space.sm, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  ghostBtn: { minHeight: 36, justifyContent: 'center' },
  alerts: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  laneTitle: { letterSpacing: 1, marginBottom: 2 },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md, minHeight: 56 },
  resultOn: { backgroundColor: colors.bgElevated },
  resultHalf: { width: '49.5%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  selected: { padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bgElevated, gap: 2 },
});
