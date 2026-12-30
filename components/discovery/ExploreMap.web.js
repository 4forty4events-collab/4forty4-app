// WEB build of ExploreMap: a real interactive map in the browser.
//
// `react-native-maps` can't be bundled for web, so Metro resolves this file instead.
// It renders the same layers as the native map with Leaflet over OpenStreetMap tiles:
// venue pins coloured by category, live experiences above them, your position and the
// search radius. Same props and callbacks as the native component, so NearbyScreen
// doesn't branch.
//
// Tiles: the OpenStreetMap Foundation's standard tile server, attributed as its
// licence requires. Its usage policy allows light use like ours; at real scale this
// should move to a paid tile provider (one URL change below). Tiles are darkened with a
// CSS filter so the map sits in Purday's night palette without a custom style server.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
// Leaflet is only needed once a map is on screen, so it loads as its own chunk
// instead of riding in the main bundle every visitor downloads.
let L = null;
const loadLeaflet = () => (L ? Promise.resolve(L) : import('leaflet').then((m) => { L = m.default ?? m; return L; }));
import { AppText, colors, isDark, fonts, tint, space, radius, useReducedMotion } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { Icon } from '../ui/Icon';
import { unit } from '../../lib/i18n/intl';
import { ExperienceMarkerCard, experienceStyle } from './ExperienceMarkerCard';
import { CoverImage } from '../ui/CoverImage';
import { useLocale } from '../../providers/LocaleProvider';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

// Leaflet's own stylesheet (served from /public/vendor/leaflet) plus the night tint,
// added once, the first time a map mounts.
function ensureCss() {
  if (typeof document === 'undefined' || document.getElementById('purday-leaflet')) return;
  const link = document.createElement('link');
  link.id = 'purday-leaflet';
  link.rel = 'stylesheet';
  link.href = '/vendor/leaflet/leaflet.css';
  document.head.appendChild(link);
  const st = document.createElement('style');
  st.textContent = [
    // One OpenStreetMap style, toned to the page: softened by day, inverted at night.
    `.purday-map .leaflet-tile-pane { filter: ${isDark ? 'invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.9) saturate(0.35)' : 'saturate(0.55) sepia(0.12) brightness(1.02)'}; }`,
    `.purday-map { background: ${colors.bgElevated2}; font-family: ${fonts.bodyMed}, system-ui, sans-serif; }`,
    `.purday-map .leaflet-control-attribution { background: ${tint(colors.bgBase, 0.9)}; color: ${colors.textLo}; }`,
    `.purday-map .leaflet-control-attribution a { color: ${colors.accent}; }`,
    `.purday-map .leaflet-bar a { background: ${colors.bgBase}; color: ${colors.textHi}; border-color: ${colors.line}; }`,
    `.purday-map .leaflet-bar a:hover { background: ${colors.bgElevated2}; }`,
    '.purday-map .leaflet-interactive:focus { outline: none; }',
  ].join('\n');
  document.head.appendChild(st);
}

function viewportOf(map) {
  const b = map.getBounds();
  const c = map.getCenter();
  return {
    latitude: c.lat,
    longitude: c.lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
    longitudeDelta: Math.abs(b.getEast() - b.getWest()),
  };
}

export function ExploreMap({
  items, experiences, center, radiusM = 5000,
  onOpenItem, onOpenExperience, onViewportChange, focusId, onSelectItem,
  // route: ordered stops [{ lat, lng }] drawn as a dashed walking line with numbers.
  route = null,
}) {
  const { t, isRTL } = useLocale();
  const markersRef = useRef(new Map()); // `${kind}-${id}` -> circleMarker
  const focusRef = useRef(focusId);
  focusRef.current = focusId;
  const selectCb = useRef(onSelectItem);
  selectCb.current = onSelectItem;
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef(null);
  const reduced = useReducedMotion();
  const [selected, setSelected] = useState(null);
  const [selectedExp, setSelectedExp] = useState(null);
  const userMoved = useRef(false);
  const [ready, setReady] = useState(false);
  const viewportCb = useRef(onViewportChange);
  viewportCb.current = onViewportChange;

  const pins = useMemo(() => (items ?? []).filter((it) => it.latitude != null && it.longitude != null), [items]);
  // Keyed on content, not array identity: callers often pass a fresh `[]`, which would
  // otherwise clear and redraw every marker on each render.
  const expKey = (experiences ?? []).map((e) => `${e.id}:${e.isLive ? 1 : 0}`).join(',');
  const expPins = useMemo(() => (experiences ?? []).filter((e) => e.latitude != null && e.longitude != null), [expKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const routeKey = (route ?? []).map((p) => `${p.lat},${p.lng}`).join('|');
  const liveNow = useMemo(() => expPins.filter((e) => e.isLive).length, [expPins]);

  // Create the map once.
  useEffect(() => {
    ensureCss();
    let cancelled = false;
    let cleanup = () => {};
    loadLeaflet().then(() => {
    const el = hostRef.current;
    if (cancelled || !el || mapRef.current) return;
    const map = L.map(el, {
      zoomControl: true,
      attributionControl: true,
      zoomAnimation: !reduced,
      fadeAnimation: !reduced,
      markerZoomAnimation: !reduced,
      keyboard: true,
    }).setView([center?.lat ?? 36.7538, center?.lng ?? 3.0588], 14);
    el.classList?.add('purday-map');
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    map.on('click', () => { setSelected(null); setSelectedExp(null); });
    map.on('dragstart zoomstart', (e) => { if (e?.originalEvent || e?.type === 'dragstart') userMoved.current = true; });
    map.on('moveend', () => viewportCb.current?.(viewportOf(map)));
    mapRef.current = map;
    // The host is laid out by React Native Web after mount; let Leaflet re-measure.
    const t = setTimeout(() => map.invalidateSize(), 60);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(el);
    cleanup = () => { clearTimeout(t); ro?.disconnect(); map.remove(); mapRef.current = null; };
    setReady(true);
    }).catch(() => { /* chunk failed to load (offline): the list stays usable */ });
    return () => { cancelled = true; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-centre when the search centre or radius changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !center) return;
    const deg = radiusM / 111000;
    userMoved.current = false;
    map.fitBounds([[center.lat - deg, center.lng - deg], [center.lat + deg, center.lng + deg]], { animate: !reduced });
  }, [ready, center?.lat, center?.lng, radiusM, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  // Redraw the layers whenever the data changes.
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (center && !routeKey) {
      L.circle([center.lat, center.lng], { radius: radiusM, color: colors.accent, weight: 1, opacity: 0.6, fillOpacity: 0.04, interactive: false }).addTo(group);
    }
    if (center) L.circleMarker([center.lat, center.lng], { radius: 8, color: colors.onMark, weight: 3, fillColor: colors.mark, fillOpacity: 1, interactive: false }).addTo(group);
    if (routeKey) {
      const pts = (route ?? []).map((p) => [p.lat, p.lng]);
      if (center) pts.unshift([center.lat, center.lng]);
      L.polyline(pts, { color: colors.accent, weight: 4, opacity: 1, lineCap: 'round', interactive: false }).addTo(group);
      (route ?? []).forEach((p, i) => {
        L.marker([p.lat, p.lng], {
          interactive: false, keyboard: false,
          icon: L.divIcon({ className: '', iconSize: [24, 24], iconAnchor: [12, 30],
            html: `<span style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:12px;background:${colors.mark};color:${colors.onMark};font:700 12px ${fonts.bodyBold},system-ui,sans-serif;border:2px solid ${colors.onMark}">${i + 1}</span>` }),
        }).addTo(group);
      });
    }
    markersRef.current = new Map();
    for (const it of pins) {
      const c = CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other;
      const isFocus = focusRef.current === `${it.kind}-${it.id}`;
      const m = L.circleMarker([it.latitude, it.longitude], {
        radius: isFocus ? 11 : 7, color: isFocus ? colors.textHi : colors.bgBase, weight: isFocus ? 3 : 2, fillColor: c, fillOpacity: 0.95,
      })
        .bindTooltip(it.title, { direction: 'top', offset: [0, -6] })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); setSelected(it); setSelectedExp(null); selectCb.current?.(it); })
        .addTo(group);
      markersRef.current.set(`${it.kind}-${it.id}`, m);
    }
    for (const e of expPins) {
      const st = experienceStyle(e.kind);
      L.circleMarker([e.latitude, e.longitude], {
        radius: e.isLive ? 11 : 9, color: st.color, weight: 3, fillColor: colors.bgBase, fillOpacity: 1,
      })
        .bindTooltip(`${st.label}: ${e.title}`, { direction: 'top', offset: [0, -8] })
        .on('click', (ev) => { L.DomEvent.stopPropagation(ev); setSelectedExp(e); setSelected(null); })
        .addTo(group);
    }
    // Frame what was found (plus the centre), until the user takes over the camera.
    if (!userMoved.current && pins.length) {
      const pts = pins.map((p) => [p.latitude, p.longitude]);
      if (center) pts.push([center.lat, center.lng]);
      map.fitBounds(L.latLngBounds(pts).pad(0.15), { animate: !reduced, maxZoom: 16 });
    }
  }, [ready, pins, expPins, center?.lat, center?.lng, radiusM, routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Highlight the place the list is pointing at, without redrawing or moving the map.
  useEffect(() => {
    const m = focusId ? markersRef.current.get(focusId) : null;
    if (!m) return undefined;
    m.setStyle({ radius: 11, color: colors.textHi, weight: 3 });
    m.setRadius?.(11);
    m.bringToFront();
    return () => { m.setStyle({ color: colors.bgBase, weight: 2 }); m.setRadius?.(7); };
  }, [focusId, pins]);

  const recenter = () => {
    const map = mapRef.current;
    if (map && center) map.setView([center.lat, center.lng], 15, { animate: !reduced });
  };

  return (
    <View style={styles.wrap}>
      <View
        ref={hostRef}
        dir="ltr"
        style={StyleSheet.absoluteFill}
        role="region"
        accessibilityLabel={t('ui.mapA11y', { n: pins.length })}
      />

      {liveNow > 0 ? (
        <View style={styles.livePill} pointerEvents="none">
          <View style={styles.liveDot} />
          <AppText variant="caption" color={colors.onLive}>{t('ui.liveNearby', { n: liveNow })}</AppText>
        </View>
      ) : null}

      {center ? (
        <Pressable style={styles.recenter} onPress={recenter} accessibilityRole="button" accessibilityLabel={t('ui.recenter')}>
          <Icon name="pin" size={20} color={colors.textHi} />
        </Pressable>
      ) : null}

      {selectedExp ? <ExperienceMarkerCard item={selectedExp} onOpen={onOpenExperience} /> : null}

      {selected && !selectedExp ? (
        <Pressable style={styles.card} onPress={() => onOpenItem?.(selected)} accessibilityRole="button" accessibilityLabel={t('travel.openPlace', { title: selected.title })}>
          {selected.imageUrl ? (
            <CoverImage uri={selected.imageUrl} style={styles.cardImg} fallbackColor={CATEGORY_COLORS[selected.category] ?? CATEGORY_COLORS.other} />
          ) : (
            <View style={[styles.cardImg, { backgroundColor: CATEGORY_COLORS[selected.category] ?? CATEGORY_COLORS.other }]} />
          )}
          <View style={styles.cardBody}>
            <AppText variant="bodySemi" numberOfLines={1}>{selected.title}</AppText>
            <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
              {selected.category ? t(`now.c_${selected.category}`) : ''}
              {selected.distanceM != null ? ` · ${(selected.distanceM / 1000).toFixed(1)} ${unit('km')}` : ''}
            </AppText>
          </View>
          <Icon name="forward" size={18} color={colors.textMute} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: 'hidden', backgroundColor: colors.bgBase },
  recenter: { position: 'absolute', end: space.base, bottom: space.base + 92, zIndex: 500, width: 46, height: 46, borderRadius: radius.sm, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', zIndex: 600, left: space.base, right: space.base, bottom: space.base, maxWidth: 460, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.sm, paddingEnd: space.md },
  cardImg: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.bgBase },
  cardBody: { flex: 1, gap: 2 },
  livePill: { position: 'absolute', zIndex: 500, top: space.base, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.live, borderRadius: 3, paddingVertical: 5, paddingHorizontal: 10 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.onLive },
});
