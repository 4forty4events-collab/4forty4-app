import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, Pressable, Switch, Linking, Platform, useWindowDimensions, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space, radius, useLayout, tint } from '../lib/theme';
import { unit } from '../lib/i18n/intl';
import { Icon } from '../components/ui/Icon';
import { RadarScope } from '../components/radar/RadarScope';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useRadarScan, useRadarFollow, MARKET_CENTRES } from '../lib/radar/useRadarScan';
import { useIsFocused } from '@react-navigation/native';
import { useSaveToggle, saveKey } from '../lib/useSaveToggle';
import { SaveMark } from '../components/ui/SaveMark';
import { useRadarAlertsSetting } from '../lib/radar/useRadarAlerts';
import { RADIUS_OPTIONS, laneResults, categoriesIn, ageParts, similarTo, whyHere } from '../lib/radar/radarModel';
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

function rawCat(id) {
  if (!id) return 'Other';
  return id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' ');
}
const INTL_LOCALE = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };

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
  const { origin, locationState, catalog, osm, results: allResults, scan, follow, setFollowState, followMoves, startWatch, stopWatch, lastFix } = useRadarScan();
  const focused = useIsFocused();
  const following = useRadarFollow({ follow, active: focused, radiusM, startWatch, stopWatch, lastFix });
  const { savedMap, toggle: toggleSave } = useSaveToggle();
  // Dismissed this visit: hidden from the list and the scope until "Show hidden".
  const [hidden, setHidden] = useState(() => new Set());
  const results = useMemo(() => allResults.filter((r) => !hidden.has(r.key)), [allResults, hidden]);
  const dismiss = (r) => { setHidden((h) => new Set(h).add(r.key)); if (selectedKey === r.key) setSelectedKey(null); };

  // The button is busy only for the fast part (location + Purday listings); the slower
  // OpenStreetMap top-up shows in the scope sweep and the source line instead.
  const busy = catalog.status === 'loading' || locationState === 'asking';
  const scanning = busy || osm.status === 'loading';
  const twoCol = width >= 1280;

  const { t, language } = useLocale();
  // Model labels carry a translation key next to their English text; ages are parts.
  const catLabel = (id) => { const k = `now.c_${id}`; const v = id ? t(k) : null; return v && v !== k ? v : rawCat(id); };
  const ageT = (iso) => {
    const a = ageParts(iso);
    if (!a) return t('radar.dateUnknown');
    if (a.k === 'date') { try { return new Intl.DateTimeFormat(INTL_LOCALE[language] ?? 'en-GB', { month: 'short', year: 'numeric' }).format(a.date); } catch { return String(a.date.getFullYear()); } }
    return t(`radar.age_${a.k}`, { n: a.n });
  };
  const centreName = t(`radar.centre${market === 'ZW' ? 'ZW' : 'DZ'}`);
  const L = (o) => (!o ? null : o.tk ? t(o.tk, { ...(o.tv ?? {}), ...(o.at !== undefined ? { age: ageT(o.at) } : {}) }) : o.text);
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
  const catalogLine = catalog.status === 'loading' ? t('radar.catScanning')
    : catalog.status === 'error' ? t('radar.catError', { e: catalog.error })
    : catalog.status === 'ok' ? (catalog.rows.length >= 100 ? t('radar.catCount100', { d: formatDistance(radiusM) }) : t('radar.catCount', { n: catalog.rows.length, d: formatDistance(radiusM) }))
    : null;
  const osmLine = (() => {
    switch (osm.status) {
      case 'loading': return osm.progress?.total > 1
        ? t('radar.osmFetchingN', { done: osm.progress.done, total: osm.progress.total })
        : t('radar.osmFetching');
      case 'live': return t('radar.osmNow', { n: osm.items.length });
      case 'cached': return t('radar.osmSaved', { n: osm.items.length, age: ageT(osm.fetchedAt) });
      case 'partial': return t('radar.osmPartial', { n: osm.items.length, age: ageT(osm.fetchedAt) });
      case 'rate_limited': return t('radar.osmWait');
      case 'unavailable': return t('radar.osmBusy');
      default: return null;
    }
  })();

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => leave(navigation)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('radar.back')} style={styles.back}>
        <Icon name="back" size={24} color={colors.textHi} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <AppText variant="title">{t('nav.radar')}</AppText>
        <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
          {origin ? `${origin.isDevice ? t('radar.yourLocation') : origin.label === (MARKET_CENTRES[market] ?? MARKET_CENTRES.DZ).label ? centreName : origin.label}${origin.accuracy ? ` · ±${Math.round(origin.accuracy)} ${unit('m')}` : ''}` : t('radar.subtitle')}
          {catalog.at ? t('radar.scannedAgo', { age: ageT(catalog.at) }) : ''}
        </AppText>
      </View>
      <Pressable
        onPress={() => rescan({ forceOsm: true })}
        disabled={busy}
        style={[styles.scanBtn, busy && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel={t('radar.scanAgain')}
      >
        {busy ? <ActivityIndicator accessibilityLabel={t('radar.loading')} size="small" color={colors.onAccent} /> : <Icon name="search" size={16} color={colors.onAccent} />}
        <AppText variant="label" color={colors.onAccent}>{busy ? t('radar.scanning') : t('radar.scanAgain')}</AppText>
      </Pressable>
    </View>
  );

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
      <AppText variant="bodySemi">{locationState === 'denied' ? t('radar.locOff') : t('radar.locFail')}</AppText>
      <AppText variant="meta" color={colors.textLo}>
        {t('radar.locWhy')}
      </AppText>
      <View style={styles.row}>
        <Pressable style={styles.ghostBtn} onPress={() => rescan()} accessibilityRole="button"><AppText variant="label" color={colors.accent2}>{t('radar.tryAgain')}</AppText></Pressable>
        <Pressable style={styles.ghostBtn} onPress={useCentre} accessibilityRole="button">
          <AppText variant="label" color={colors.accent2}>{t('radar.scanCentre', { place: centreName })}</AppText>
        </Pressable>
      </View>
    </View>
  ) : null);

  const controls = (
    <View style={{ gap: space.sm }}>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('radar.scanRadius')}>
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
              <AppText variant="label" color={c.id === category ? colors.onAccent : colors.textHi}>{c.id === 'all' ? t('radar.everything') : catLabel(c.id)} · {c.n}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const sources = (
    <View style={styles.sources}>
      {hidden.size ? (
        <Pressable onPress={() => setHidden(new Set())} accessibilityRole="button" style={styles.ghostBtn}>
          <AppText variant="label" color={colors.accent2}>{t('radar.showHidden', { n: hidden.size })}</AppText>
        </Pressable>
      ) : null}
      {catalogLine ? <AppText variant="caption" color={catalog.status === 'error' ? colors.danger : colors.textLo}>{catalogLine}</AppText> : null}
      {osmLine ? <AppText variant="caption" color={osm.status === 'unavailable' ? colors.danger : colors.textLo}>{osmLine}</AppText> : null}
      {osm.items.length || osm.status === 'live' || osm.status === 'cached' ? (
        <Pressable onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})} accessibilityRole="link">
          <AppText variant="caption" color={colors.textMute}>{t('radar.osmCredit')}</AppText>
        </Pressable>
      ) : null}
    </View>
  );

  const followCard = (
    <View style={styles.alerts}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodySemi">{t('radar.followTitle')}</AppText>
        <AppText variant="meta" color={colors.textLo}>
          {follow ? (following ? t('radar.followOn', { d: formatDistance(Math.max(150, radiusM * 0.25)) }) : t('radar.followPaused')) : t('radar.followOff')}
        </AppText>
        {follow && followMoves > 1 ? <AppText variant="caption" color={colors.textMute}>{t('radar.followMoves', { n: followMoves - 1 })}</AppText> : null}
      </View>
      <Switch
        value={follow}
        onValueChange={(on) => setFollowState(on)}
        accessibilityLabel={t('radar.followTitle')}
        trackColor={{ true: colors.accent, false: colors.line }}
      />
    </View>
  );

  const alertsCard = (
    <View style={styles.alerts}>
      <View style={{ flex: 1 }}>
        <AppText variant="bodySemi">{t('radar.alertsTitle')}</AppText>
        <AppText variant="meta" color={colors.textLo}>
          {userId
            ? t('radar.alertsOn')
            : t('radar.alertsSignIn')}
        </AppText>
      </View>
      <Switch
        value={!!userId && alerts.enabled}
        onValueChange={toggleAlerts}
        accessibilityLabel={t('radar.alertsTitle')}
        trackColor={{ true: colors.accent, false: colors.line }}
      />
    </View>
  );

  const resultRow = (r) => {
    const dot = r.origin === 'osm' ? colors.textLo : (CATEGORY_COLORS[r.category] ?? CATEGORY_COLORS.other);
    const meta = [r.approxLocation ? t('radar.approx') : r.distanceText, r.walkMins ? t('radar.minWalk', { n: r.walkMins }) : null].filter(Boolean).join(' · ');
    const status = L(r.timing) ?? L(r.open) ?? null;
    const statusColor = r.timing?.live || r.open?.open ? colors.success : r.open && r.open.known && !r.open.open ? colors.textMute : colors.textLo;
    return (
      <View key={r.key} style={[styles.resultWrap, twoCol && styles.resultHalf, r.key === selectedKey && styles.resultOn]}>
      <Pressable
        onPress={() => open(r)}
        onHoverIn={() => setSelectedKey(r.key)}
        style={({ pressed, hovered }) => [styles.result, (pressed || hovered) && styles.resultOn]}
        accessibilityRole="button"
        accessibilityLabel={`${r.name}. ${meta}. ${status ?? ''}`}
      >
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodySemi" numberOfLines={1}>{r.name}</AppText>
          <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
            {catLabel(r.category)}{r.kind === 'event' && r.venueName ? t('radar.atVenue', { venue: r.venueName }) : ''}{meta ? ` · ${meta}` : ''}
          </AppText>
          {status ? <AppText variant="label" color={statusColor}>{status}</AppText> : null}
          <AppText variant="caption" color={colors.textMute} numberOfLines={1}>
            {L(r.sourceInfo)}
            {r.rating ? ` · ★ ${Number(r.rating).toFixed(1)}${r.reviewCount ? ` (${r.reviewCount})` : ''}` : ''}
            {r.recentPosts ? ` · ${r.recentPosts === 1 ? t('radar.moments1') : t('radar.momentsN', { n: r.recentPosts })}` : ''}
          </AppText>
        </View>
        {r.origin === 'osm' ? <Icon name="directions" size={16} color={colors.textMute} /> : null}
      </Pressable>
        {r.origin === 'catalog' ? (
          <Pressable onPress={() => toggleSave({ kind: r.kind === 'event' ? 'event' : 'venue', id: r.id, title: r.name }, !savedMap[saveKey({ kind: r.kind, id: r.id })])} hitSlop={8} style={styles.rowAction} accessibilityRole="button" aria-pressed={!!savedMap[saveKey({ kind: r.kind, id: r.id })]} accessibilityLabel={`${savedMap[saveKey({ kind: r.kind, id: r.id })] ? t('ui.saved') : t('ui.save')}: ${r.name}`}>
            <SaveMark saved={!!savedMap[saveKey({ kind: r.kind, id: r.id })]} size={18} offColor={colors.textLo} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => dismiss(r)} hitSlop={8} style={styles.rowAction} accessibilityRole="button" accessibilityLabel={t('radar.hideA11y', { name: r.name })}>
          <AppText variant="bodySemi" color={colors.textMute}>×</AppText>
        </Pressable>
      </View>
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
            <AppText variant="meta" color={colors.textLo}>{t('now.radarPlanSub')}</AppText>
          </View>
          <AppText variant="bodySemi" color={colors.accent}>→</AppText>
        </Pressable>
      ) : null}
      {noResults ? (
        <View style={styles.notice}>
          <AppText variant="bodySemi">{t('radar.nothingWithin', { d: formatDistance(radiusM) })}</AppText>
          <AppText variant="meta" color={colors.textLo}>
            {osm.status === 'unavailable'
              ? t('radar.osmDownEmpty')
              : t('radar.nothingMatch')}
          </AppText>
          {radiusM < 5000 ? (
            <Pressable style={styles.ghostBtn} onPress={() => pickRadius(RADIUS_OPTIONS[RADIUS_OPTIONS.indexOf(radiusM) + 1] ?? 5000)} accessibilityRole="button">
              <AppText variant="label" color={colors.accent2}>{t('radar.widen')}</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {lanes.map((lane) => (
        <View key={lane.id} style={{ gap: space.xs }}>
          <AppText variant="caption" color={colors.textMute} style={styles.laneTitle}>{t(`radar.lane_${lane.id}`)} · {lane.items.length}</AppText>
          <View style={twoCol ? styles.grid : null}>
            {lane.items.slice(0, lane.id === 'osm' || lane.id === 'around' ? 26 : 12).map(resultRow)}
          </View>
        </View>
      ))}
    </View>
  );

  const why = selected ? whyHere(selected) : []; const alike = selected ? similarTo(results, selected) : [];
  const selectedCard = selected ? (
    <View style={styles.selected}>
      <Pressable onPress={() => open(selected)} style={styles.selectedMain} accessibilityRole="button">
        <AppText variant="bodySemi" numberOfLines={1}>{selected.name}</AppText>
        <AppText variant="meta" color={colors.textLo}>
          {catLabel(selected.category)} · {selected.approxLocation ? t('radar.approx') : selected.distanceText}{selected.walkMins ? ` · ${t('radar.minWalk', { n: selected.walkMins })}` : ''}
        </AppText>
        {why.length ? <AppText variant="meta" color={colors.accent2}>{why.map((w) => t(w.tk, w.tv)).join(' · ')}</AppText> : null}
        <AppText variant="caption" color={colors.textMute}>{L(selected.sourceInfo)}</AppText>
      </Pressable>
      {alike.length ? (
        <View style={styles.alike}>
          <AppText variant="label" color={colors.textLo}>{t('radar.similar')}</AppText>
          {alike.map(({ row, apartM }) => (
            <Pressable key={row.key} onPress={() => open(row)} style={styles.alikeRow} accessibilityRole="button">
              <AppText variant="bodySemi" numberOfLines={1}>{row.name}</AppText>
              <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{[t('radar.whySame', { kind: catLabel(row.category), d: formatDistance(apartM) }), ...whyHere(row).slice(0, 2).map((w) => t(w.tk, w.tv))].join(' · ')}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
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
            {followCard}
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
          {followCard}
          {scopeBlock}
          {list}
          {alertsCard}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  planCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: 2, borderTopColor: colors.accent, borderBottomWidth: 1, borderBottomColor: colors.line },
  primer: { gap: space.sm, paddingVertical: space.base, borderTopWidth: 2, borderTopColor: colors.accent },
  primerBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: space.base, borderRadius: radius.sm, backgroundColor: colors.accent },
  container: { flex: 1, backgroundColor: colors.bgBase },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  scanBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, paddingHorizontal: 14, minHeight: 40, borderRadius: radius.sm },
  wideRow: { flex: 1, flexDirection: 'row' },
  wideLeft: { width: 420, flexGrow: 0, borderEndWidth: 1, borderEndColor: colors.line },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  sources: { gap: 4 },
  notice: { gap: space.sm, paddingVertical: space.base, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  ghostBtn: { minHeight: 36, justifyContent: 'center' },
  alerts: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.base, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  laneTitle: { marginBottom: 2 },
  resultWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md },
  result: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.sm, borderRadius: radius.md, minHeight: 56 },
  resultOn: { backgroundColor: colors.bgElevated },
  resultHalf: { width: '49.5%' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  dot: { width: 10, height: 10, borderRadius: 1 },
  rowAction: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  selectedMain: { minHeight: 44, gap: 2 }, alike: { marginTop: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: colors.line }, alikeRow: { minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
  selected: { padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.bgElevated, gap: 2 },
});
