import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { leave } from '../lib/leave';
import { Icon } from '../components/ui/Icon';
import { FadeSwap } from '../components/motion';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useLocation } from '../providers/LocationProvider';
import { CATEGORY_COLORS } from '../lib/categories';
import { discoveryService } from '../lib/discovery/services/discoveryService';
import { useDiscovery } from '../lib/discovery/hooks/useDiscovery';
import { useCategoryFacets } from '../lib/discovery/hooks/useCategoryFacets';
import { DiscoveryList } from '../components/discovery/DiscoveryList';
import { ExploreMap } from '../components/discovery/ExploreMap';
import { useMapExperiences } from '../lib/discovery/hooks/useMapExperiences';
import { regionToBounds } from '../lib/discovery/repositories/mapRepository';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { MARKET_CENTRES } from '../lib/radar/useRadarScan';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';

const RADII = [1000, 5000, 10000, 25000];

// Nearby: everything around the user, closest first (PostGIS distance). Gated on
// location — prompts if we don't have it yet, explains if it's off. Radius +
// category are just more DiscoveryQuery fields on the same pipeline.
export default function NearbyScreen({ navigation, route }) {
  const { market } = useMarket();
  const { t } = useLocale();
  const kmLabel = (m) => t('near.km', { n: m / 1000 });
  const catLabel = (c) => t(`taste.pl_${c}`); // inside a sentence
  const catChip = (c) => { const w = catLabel(c); return w.charAt(0).toUpperCase() + w.slice(1); };
  const { coords: deviceCoords, status, request, error } = useLocation();
  const { isDesktop } = useLayout();
  // Without location, the user can still explore the market's city centre. It is
  // labelled as such everywhere it's used, never presented as their position.
  const [useCentre, setUseCentre] = useState(false);
  const centre = MARKET_CENTRES[market] ?? null;
  const coords = deviceCoords ?? (useCentre && centre ? { lat: centre.lat, lng: centre.lng } : null);
  const cityName = centre ? t(`near.city_${market}`) : '';
  const onCentre = !deviceCoords && !!coords;
  const { data: facets = [] } = useCategoryFacets(market);
  const [category, setCategory] = useState('all');
  const [radiusM, setRadiusM] = useState(5000);
  // Opens on the map when launched via the Discover "Map" button; list otherwise.
  const [view, setView] = useState(route?.params?.initialView === 'map' ? 'map' : 'list'); // 'list' | 'map'

  const query = useMemo(
    () => discoveryService.nearby({
      market,
      near: coords,
      radiusM,
      categories: category === 'all' ? null : [category],
    }),
    [market, coords, radiusM, category],
  );

  // Map wants a denser single page of pins than the paginated list; same query
  // otherwise, so switching views hits a warm cache.
  const mapQuery = useMemo(
    () => discoveryService.nearby({
      market,
      near: coords,
      radiusM,
      categories: category === 'all' ? null : [category],
      limit: 60,
    }),
    [market, coords, radiusM, category],
  );
  const showMap = isDesktop || view === 'map';
  // Desktop map <-> list link: hovering a card lights its pin; clicking a pin scrolls to its card.
  const [hoverKey, setHoverKey] = useState(null);
  const [pickedKey, setPickedKey] = useState(null);
  const { items: mapItems } = useDiscovery(mapQuery, { enabled: !!coords && showMap });

  // ---- Experiences layer ---------------------------------------------------
  // The viewport, debounced. The map reports its region on every settle; asking the
  // server on each one would be a request per pan. 400 ms is long enough to coalesce a
  // flick into one query and short enough that the markers feel attached to the map.
  const [bounds, setBounds] = useState(null);
  const boundsTimer = useRef(null);
  const onViewportChange = useCallback((region) => {
    const b = regionToBounds(region);
    if (!b) return;
    if (boundsTimer.current) clearTimeout(boundsTimer.current);
    boundsTimer.current = setTimeout(() => setBounds(b), 400);
  }, []);
  useEffect(() => () => { if (boundsTimer.current) clearTimeout(boundsTimer.current); }, []);

  // Seed from the initial region so markers are present on first paint, before the map
  // has reported a viewport of its own.
  useEffect(() => {
    if (!coords || bounds) return;
    const d = Math.max((radiusM / 111000) * 2.4, 0.02) / 2;
    setBounds({
      minLat: coords.lat - d, maxLat: coords.lat + d,
      minLng: coords.lng - d, maxLng: coords.lng + d,
    });
  }, [coords, radiusM, bounds]);

  const { data: experiences = [] } = useMapExperiences(bounds, {
    market,
    category,   // the same chip that filters the venue layer
    enabled: !!coords && showMap,
  });

  const onPressItem = (item) => navigation.navigate('ListingDetail', { item });

  // Marker taps route to the thing the marker represents. An outing opens its workspace
  // (a public outing a visitor is not on still opens read-only); a busy venue opens the
  // listing. Back returns to the map with its viewport and selection intact, because
  // both live in this screen's state rather than in the route.
  const onOpenExperience = useCallback((e) => {
    if (!e) return;
    if (e.kind === 'live_spot') {
      if (e.placeId) navigation.navigate('ListingDetail', { id: e.placeId, kind: 'venue' });
      return;
    }
    navigation.navigate('TripWorkspace', { tripId: e.id, title: e.title });
  }, [navigation]);

  // Opened straight from a link it is titled "Map"; either way there is a way out.
  const canBack = navigation.canGoBack();
  const TopBar = (
    <View style={styles.topBar}>
      {(
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button">
          <AppText variant="label" color={colors.textHi}>‹ {t('common.back')}</AppText>
        </TouchableOpacity>
      )}
      <View style={{ alignItems: 'center' }}>
        <AppText variant="heading">{canBack ? t('near.nearby') : t('near.map')}</AppText>
        {onCentre && centre ? <AppText variant="caption" color={colors.textMute}>{t('near.around', { city: cityName })}</AppText> : null}
      </View>
      <View style={{ width: 48 }} />
    </View>
  );

  // Location gate: no coordinates yet.
  if (!coords) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        {TopBar}
        <View style={styles.gate}>
          <Icon name="pin" size={44} color={colors.accent} />
          <AppText variant="title" style={styles.gateTitle}>{t('near.gateTitle')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.gateBody}>
            {t('near.gateBody')}
          </AppText>
          {status === 'denied' && (
            <AppText variant="label" color={colors.danger} style={styles.gateNote}>
              {t('near.gateDenied')}
            </AppText>
          )}
          {status === 'error' && error ? <AppText variant="label" color={colors.danger} style={styles.gateNote}>{t('near.gateError')}</AppText> : null}
          <Button
            label={status === 'denied' ? t('err.retry') : t('near.enable')}
            loading={status === 'requesting'}
            onPress={request}
            full={false}
            style={styles.gateButton}
          />
          {centre ? (
            <Button
              label={t('near.exploreCity', { city: cityName })}
              variant="secondary"
              onPress={() => setUseCentre(true)}
              full={false}
              style={styles.gateButton}
            />
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {TopBar}

      <View style={styles.radiusRow}>
        {RADII.map((m) => {
          const on = radiusM === m;
          return (
            <TouchableOpacity accessibilityRole="button" aria-pressed={on} key={m} style={[styles.radiusChip, on && styles.radiusChipActive]} onPress={() => setRadiusM(m)}>
              <AppText variant="label" color={on ? colors.onMark : colors.textHi}>{kmLabel(m)}</AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {isDesktop ? (
        // Desktop: the map is the stage and the list is a side panel that stays in sync.
        // Both show the same query, so whatever is pinned is also listed (keyboard and
        // screen-reader users get the full content from the list).
        <View style={styles.split}>
          <View style={styles.splitMap}>
        <ExploreMap
            items={mapItems}
            experiences={experiences}
            center={coords}
            radiusM={radiusM}
            onOpenItem={onPressItem}
            onOpenExperience={onOpenExperience}
            onViewportChange={onViewportChange}
            focusId={hoverKey ?? pickedKey}
            onSelectItem={(it) => setPickedKey(`${it.kind}-${it.id}`)}
          />
          </View>
          <View style={styles.splitList}>
            <View style={styles.panelChips}>
              <Chip label={t('near.all')} selected={category === 'all'} onPress={() => setCategory('all')} />
              {facets.map(({ category: c }) => (
                <Chip key={c} label={catChip(c)} tint={CATEGORY_COLORS[c]} selected={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
        <DiscoveryList
            query={query}
            onPressItem={onPressItem}
            enableAddToTrip
            maxColumns={isDesktop ? 1 : undefined}
            highlightKey={hoverKey ?? pickedKey}
            scrollToKey={pickedKey}
            onHoverItem={(it) => setHoverKey(it ? `${it.kind}-${it.id}` : null)}
            emptyText={category === 'all' ? t('near.none', { d: kmLabel(radiusM) }) : t('near.noneCat', { d: kmLabel(radiusM), cat: catLabel(category) })}
          />
          </View>
        </View>
      ) : (
        <>
      <View style={styles.controlsRow}>
        <View style={styles.railWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
            <Chip label={t('near.all')} selected={category === 'all'} onPress={() => setCategory('all')} />
            {facets.map(({ category: c }) => (
              <Chip key={c} label={catChip(c)} tint={CATEGORY_COLORS[c]} selected={category === c} onPress={() => setCategory(c)} />
            ))}
          </ScrollView>
        </View>
        <View style={styles.toggle}>
          {['list', 'map'].map((v) => (
            <TouchableOpacity key={v} style={[styles.toggleItem, view === v && styles.toggleItemActive]} onPress={() => setView(v)} accessibilityRole="button" aria-pressed={view === v}>
              <Icon name={v === 'list' ? 'list' : 'map'} size={16} color={view === v ? colors.onMark : colors.textLo} />
              <AppText variant="label" color={view === v ? colors.onMark : colors.textLo}>{t(`near.${v}`)}</AppText>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FadeSwap swapKey={view} style={{ flex: 1 }}>
      {view === 'map' ? (
        <ExploreMap
          items={mapItems}
          experiences={experiences}
          center={coords}
          radiusM={radiusM}
          onOpenItem={onPressItem}
          onOpenExperience={onOpenExperience}
          onViewportChange={onViewportChange}
        />
      ) : (
        <DiscoveryList
          query={query}
          onPressItem={onPressItem}
          enableAddToTrip
          emptyText={category === 'all' ? t('near.none', { d: kmLabel(radiusM) }) : t('near.noneCat', { d: kmLabel(radiusM), cat: catLabel(category) })}
        />
      )}
      </FadeSwap>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  split: { flex: 1, flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line },
  splitMap: { flex: 1, minWidth: 0 },
  splitList: { width: 440, borderStartWidth: 1, borderStartColor: colors.line, backgroundColor: colors.bgBase },
  panelChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, padding: space.base, borderBottomWidth: 1, borderBottomColor: colors.line },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.md, paddingBottom: space.sm },
  gate: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl, gap: space.sm },
  gateEmoji: { fontSize: 44, marginBottom: 4 },
  gateTitle: { textAlign: 'center' },
  gateBody: { textAlign: 'center', lineHeight: 22 },
  gateNote: { textAlign: 'center', lineHeight: 19, marginTop: 4 },
  gateButton: { marginTop: space.md, minWidth: 180 },
  radiusRow: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.base, paddingVertical: 6 },
  radiusChip: { flex: 1, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, paddingVertical: 8, alignItems: 'center' },
  radiusChipActive: { backgroundColor: colors.mark, borderColor: colors.mark },
  controlsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  railWrap: { flex: 1, minWidth: 0, height: 44, marginEnd: space.sm },
  chipScroll: { flexGrow: 0 },
  chipScrollContent: { paddingHorizontal: space.base, paddingVertical: 6, gap: space.sm, alignItems: 'center' },
  toggle: { flexDirection: 'row', marginEnd: space.base, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, overflow: 'hidden' },
  toggleItem: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12 },
  toggleItemActive: { backgroundColor: colors.mark },
});
