import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Constants from 'expo-constants';
import { AppText, colors, space, radius } from '../../lib/theme';
import { CATEGORY_COLORS, categoryLabel } from '../../lib/categories';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { darkMapStyle } from './mapStyle';
import { ExperienceMarkerCard, experienceStyle } from './ExperienceMarkerCard';
import { CoverImage } from '../ui/CoverImage';

// react-native-maps has NO Expo Go support (the native view is not bundled), so
// importing/rendering it there crashes. We therefore load it only OUTSIDE Expo Go,
// via a guarded require, and fall back to a friendly panel in Expo Go. This keeps the
// standard `npx expo start` (Expo Go) workflow crash-free; the real map lights up
// automatically in a custom dev build. No PROVIDER_GOOGLE — the default provider
// (Apple Maps on iOS / Google on Android) avoids the Google-only key requirement.
const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';

let MapView = null;
let Marker = null;
if (!IS_EXPO_GO) {
  try {
    const Maps = require('react-native-maps');
    MapView = Maps.default ?? Maps.MapView ?? null;
    Marker = Maps.Marker ?? null;
  } catch {
    MapView = null; // native module absent — degrade to the fallback
  }
}
const MAPS_AVAILABLE = !!MapView && !!Marker;

// Shown wherever the native map can't run (Expo Go). Keeps the surface useful — it
// reflects how many places are around and points back to the working List view.
function MapFallback({ count }) {
  return (
    <View style={styles.fallback}>
      <Icon name="pin" size={30} color={colors.textLo} />
      <AppText variant="title" style={styles.fallbackTitle}>Map view needs the full app</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.fallbackBody}>
        The interactive map runs in the installed app build, not Expo Go.
        {count ? ` There ${count === 1 ? 'is' : 'are'} ${count} place${count === 1 ? '' : 's'} nearby — switch to List to explore them.` : ' Switch to List to explore what’s nearby.'}
      </AppText>
    </View>
  );
}

// The interactive exploration map.
//
// Two layers, deliberately separate:
//   VENUES       category-tinted default pins — the pre-existing behaviour, untouched
//   EXPERIENCES  what is HAPPENING: live outings, upcoming outings, and venues with
//                present-tense activity
//
// Still presentational: it takes both lists and reports its viewport, and never fetches.
// The parent owns the queries, which is what keeps the map's visibility rules identical
// to Discover's rather than a second implementation of them.
export function ExploreMap({
  items, experiences, center, radiusM = 5000,
  onOpenItem, onOpenExperience, onViewportChange,
}) {
  const { t } = useLocale();
  const mapRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [selectedExp, setSelectedExp] = useState(null);

  const region = useMemo(() => {
    const delta = Math.max((radiusM / 111000) * 2.4, 0.02);
    return { latitude: center.lat, longitude: center.lng, latitudeDelta: delta, longitudeDelta: delta };
  }, [center, radiusM]);

  const pins = useMemo(
    () => (items ?? []).filter((it) => it.latitude != null && it.longitude != null),
    [items],
  );

  const expPins = useMemo(
    () => (experiences ?? []).filter((e) => e.latitude != null && e.longitude != null),
    [experiences],
  );

  // The map fires this continuously while a finger is down; only the settled region is
  // worth a query, so the parent is told once the gesture ends. It debounces further and
  // quantizes the box, so a pan that lands near where it started is a cache hit.
  const onRegionDone = useCallback((r) => { onViewportChange?.(r); }, [onViewportChange]);

  const clearSelection = useCallback(() => { setSelected(null); setSelectedExp(null); }, []);

  const liveNow = useMemo(() => expPins.filter((e) => e.isLive).length, [expPins]);

  if (!MAPS_AVAILABLE) return <MapFallback count={pins.length} />;

  const recenter = () => mapRef.current?.animateToRegion(region, 350);

  return (
    <View style={styles.wrap}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        customMapStyle={darkMapStyle}
        showsUserLocation
        showsMyLocationButton={false}
        onPress={clearSelection}
        onRegionChangeComplete={onRegionDone}
      >
        {pins.map((it) => (
          <Marker
            key={`${it.kind}-${it.id}`}
            coordinate={{ latitude: it.latitude, longitude: it.longitude }}
            pinColor={CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other}
            onPress={(e) => { e.stopPropagation?.(); setSelected(it); setSelectedExp(null); }}
          />
        ))}

        {/* Experiences ride ABOVE the venue pins: a place that is busy right now matters
            more than the fact that it exists. `tracksViewChanges={false}` is not optional
            on a custom-child marker — without it react-native-maps re-rasterizes the view
            on every frame and the map stutters as soon as there are more than a handful. */}
        {expPins.map((e) => {
          const st = experienceStyle(e.kind);
          return (
            <Marker
              key={`exp-${e.kind}-${e.id}`}
              coordinate={{ latitude: e.latitude, longitude: e.longitude }}
              onPress={(ev) => { ev.stopPropagation?.(); setSelectedExp(e); setSelected(null); }}
              tracksViewChanges={false}
              zIndex={e.isLive ? 3 : 2}
              anchor={{ x: 0.5, y: 0.5 }}
              accessibilityLabel={`${st.label}: ${e.title}`}
            >
              <View style={[styles.expPin, { borderColor: st.color }]}>
                <View style={[styles.expDot, { backgroundColor: st.color }]} />
                {e.kind === 'live_spot' && e.liveCount > 1 ? (
                  <AppText variant="caption" color={st.color} style={styles.expCount}>{e.liveCount}</AppText>
                ) : null}
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* Hidden entirely when nothing is live, rather than reading "0 live nearby".
          Same rule as the Live Pulse card: a stat with no data behind it is omitted, not
          shown as a zero. The venue layer keeps the map useful on its own. */}
      {liveNow > 0 ? (
        <View style={styles.livePill} pointerEvents="none">
          <View style={styles.liveDot} />
          <AppText variant="caption" color={colors.textHi}>
            {liveNow} live nearby
          </AppText>
        </View>
      ) : null}

      <Pressable accessibilityRole="button" style={styles.recenter} onPress={recenter} hitSlop={8} accessibilityLabel={t('ui.recenter')}>
        <Icon name="pin" size={20} color={colors.textHi} />
      </Pressable>

      {selectedExp && (
        <ExperienceMarkerCard item={selectedExp} onOpen={onOpenExperience} />
      )}

      {selected && !selectedExp && (
        <Pressable style={styles.card} onPress={() => onOpenItem?.(selected)}>
          {selected.imageUrl ? (
            <CoverImage uri={selected.imageUrl} style={styles.cardImg} fallbackColor={CATEGORY_COLORS[selected.category] ?? CATEGORY_COLORS.other} />
          ) : (
            <View style={[styles.cardImg, { backgroundColor: CATEGORY_COLORS[selected.category] ?? CATEGORY_COLORS.other }]} />
          )}
          <View style={styles.cardBody}>
            <AppText variant="bodySemi" numberOfLines={1}>{selected.title}</AppText>
            <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
              {categoryLabel(selected.category) ?? ''}
              {selected.distanceM != null ? ` · ${(selected.distanceM / 1000).toFixed(1)} km` : ''}
            </AppText>
          </View>
          <Icon name="forward" size={18} color={colors.textMute} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl, gap: space.sm },
  fallbackTitle: { textAlign: 'center', marginTop: space.xs },
  fallbackBody: { textAlign: 'center', lineHeight: 21 },
  recenter: { position: 'absolute', end: space.base, bottom: space.base + 92, width: 46, height: 46, borderRadius: 23, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', left: space.base, right: space.base, bottom: space.base, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.sm, paddingEnd: space.md },
  cardImg: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.bgBase },
  cardBody: { flex: 1, gap: 2 },
  expPin: { minWidth: 22, height: 22, paddingHorizontal: 4, borderRadius: 11, borderWidth: 2, backgroundColor: colors.bgBase, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 3 },
  expDot: { width: 8, height: 8, borderRadius: 4 },
  livePill: { position: 'absolute', top: space.base, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: 12 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  expCount: { fontSize: 10, lineHeight: 12 },
});
