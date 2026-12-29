import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, TextInput, ScrollView, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocation } from '../providers/LocationProvider';
import { useLocale } from '../providers/LocaleProvider';
import { discoveryService } from '../lib/discovery/services/discoveryService';
import { useCategoryFacets } from '../lib/discovery/hooks/useCategoryFacets';
import { useSuggestions } from '../lib/discovery/hooks/useSuggestions';
import { useDiscovery } from '../lib/discovery/hooks/useDiscovery';
import { DiscoveryList } from '../components/discovery/DiscoveryList';
import { ExploreMap } from '../components/discovery/ExploreMap';
import { useSearchPeople } from '../lib/social/hooks';
import { Avatar } from '../components/social/PostCard';
import { SearchFilterSheet, DEFAULT_FILTERS } from '../components/discovery/SearchFilterSheet';
import { getRecentSearches, addRecentSearch, clearRecentSearches } from '../lib/discovery/recentSearches';
import { getSavedSearches, saveSearch, removeSavedSearch } from '../lib/discovery/savedSearches';
import { useVoiceSearch } from '../lib/voice/useVoiceSearch';
import { useMarketClock } from '../lib/moment/hooks';
import { INTENTS, intentOf, openNowFilter } from '../lib/search/intents';
import { useAreaCounts, areaName, AREAS, AREA_RADIUS_M } from '../lib/search/areas';
import { understand, isWish, fold } from '../lib/search/understand';
import { useWish } from '../lib/search/useWish';
import { useSession } from '../providers/SessionProvider';
import { WishResults, wishChips, without } from '../components/search/WishResults';
import { catText } from '../components/moment/RouteTimeline';
import { CATEGORY_COLORS } from '../lib/categories';
import { AppText, colors, space, radius, fonts, useLayout, TAP } from '../lib/theme';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';

// Search: one place to find anything in the city — by name (fuzzy, the `discover` RPC),
// by what you're after (intents), by neighbourhood (places within 1.2 km of its centre),
// by category, or people. Results switch between a list and a map, and hand off to
// Right now (a timed walk from that area or from you) and to outings (add from any card).
// Filters, saved and recent searches all ride the same DiscoveryQuery pipeline.
export default function SearchScreen({ navigation, route }) {
  const { isDesktop } = useLayout();
  const { market } = useMarket();
  const { coords, request: requestLocation } = useLocation();
  const { t, language, isRTL } = useLocale();
  const { data: facets = [] } = useCategoryFacets(market);
  const { data: areas = [] } = useAreaCounts(market);
  const now = useMarketClock(market); const { session } = useSession();

  const [raw, setRaw] = useState(route.params?.q ?? '');
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(route.params?.q ?? '');           // debounced/committed term
  // Discover's index opens Search on one kind of place.
  const asked = route.params?.category;
  const [filters, setFilters] = useState(() => (asked ? { ...DEFAULT_FILTERS, category: asked } : DEFAULT_FILTERS));
  useEffect(() => { if (asked) setFilters((f) => ({ ...f, category: asked })); }, [asked]);
  const askedText = route.params?.q; // an outing's page asks for the places where it goes
  useEffect(() => { if (askedText) { setRaw(askedText); setText(askedText); } }, [askedText]);
  const askedKind = route.params?.kind; // "Find people" opens on people
  useEffect(() => { if (askedKind) setFilters((f) => ({ ...f, kind: askedKind })); }, [askedKind]);
  const [intent, setIntent] = useState(null);     // INTENTS key
  const [areaKey, setAreaKey] = useState(null);
  const [view, setView] = useState('list');       // 'list' | 'map'
  const [filterOpen, setFilterOpen] = useState(false);
  const [recent, setRecent] = useState([]);
  const [saved, setSaved] = useState([]);

  const refreshRecent = useCallback(() => getRecentSearches().then(setRecent), []);
  const refreshSaved = useCallback(() => getSavedSearches().then(setSaved), []);
  useEffect(() => { refreshRecent(); refreshSaved(); }, [refreshRecent, refreshSaved]);

  // Debounce keystrokes so we hit the RPC ~5x/sec at most.
  useEffect(() => { const id = setTimeout(() => setText(raw.trim()), 300); return () => clearTimeout(id); }, [raw]);

  const it = intentOf(intent);
  const area = areaKey ? areas.find((a) => a.key === areaKey) ?? null : null;
  const nearMissing = !!it?.near && !coords;
  const active = text.length >= 2 || !!it || !!area || filters.category !== 'all';
  const { data: suggestions = [] } = useSuggestions(market, text, coords);
  const voice = useVoiceSearch({ onResult: (v) => runTerm(v) });

  // People are a separate source (search_people), so 'people' both adds the strip and
  // suppresses the venue/event list rather than being passed to the discover RPC.
  const peopleOnly = filters.kind === 'people';
  const showPeople = (filters.kind === 'all' || peopleOnly) && text.length >= 2;
  const { data: people = [] } = useSearchPeople(text, showPeople && !!session);

  const filterCount = (filters.kind !== 'all' ? 1 : 0) + (filters.category !== 'all' ? 1 : 0) + (filters.sort !== 'relevance' ? 1 : 0);

  const query = useMemo(() => {
    const near = area ? { lat: area.lat, lng: area.lng, radiusM: AREA_RADIUS_M }
      : it?.near && coords ? { lat: coords.lat, lng: coords.lng, radiusM: 3000 } : coords;
    const categories = filters.category !== 'all' ? [filters.category] : it?.categories ?? null;
    const kinds = filters.kind !== 'all' && filters.kind !== 'people' ? [filters.kind] : it?.kinds ?? (it?.openNow ? ['venue'] : null);
    // Without a term, "best match" has nothing to match: rank by distance in an area or
    // near you, otherwise by rating × reviews.
    const sort = filters.sort !== 'relevance' ? filters.sort
      : text.length >= 2 ? 'relevance' : (area || it?.near) ? 'distance' : 'trending';
    return discoveryService.search({ market, text: text.length >= 2 ? text : '', near, categories, kinds, sort });
  }, [market, text, coords, filters, intent, areaKey, area?.lat]); // eslint-disable-line react-hooks/exhaustive-deps

  // A sentence that says what someone wants is answered as one; a name is looked up as before.
  const [exact, setExact] = useState(null); const [dropped, setDropped] = useState(() => new Set()); const [added, setAdded] = useState(() => new Set());
  useEffect(() => { setDropped(new Set()); setAdded(new Set()); }, [text]);
  const minute = Math.floor(now.getTime() / 300e3); const read = useMemo(() => (text.length >= 3 ? understand(text, { now, market }) : null), [text, market, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  const wishing = !!read && exact !== text && isWish(read) && !it && !area && filterCount === 0;
  const wish = useMemo(() => { if (!wishing) return null; const u = without(read, dropped); return added.size ? { ...u, ...Object.fromEntries([...added].map((k) => [k, true])) } : u; }, [wishing, read, dropped, added]);
  const answer = useWish(wish, { market, coords, now });
  const wishArea = wish ? areas.find((a) => a.key === (wish.area ?? wish.notArea)) ?? AREAS[market]?.find((a) => a.key === (wish.area ?? wish.notArea)) : null;

  const filterItems = useMemo(() => (it?.openNow ? openNowFilter(now) : null), [intent, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapData = useDiscovery(query, { enabled: active && !wish && view === 'map' && !peopleOnly });
  const mapItems = useMemo(() => {
    const items = mapData.items ?? [];
    return (filterItems ? items.filter(filterItems) : items).filter((x) => x.latitude != null);
  }, [mapData.items, filterItems]);

  const runTerm = (term) => { setRaw(term); setText(term.trim()); if (term.trim()) addRecentSearch(term).then(refreshRecent); };
  const onPressItem = (item) => { if (text) addRecentSearch(text).then(refreshRecent); navigation.navigate('ListingDetail', { item }); };
  const applySaved = (s) => { setFilters(s.filters ?? DEFAULT_FILTERS); setIntent(s.intent ?? null); setAreaKey(s.area ?? null); runTerm(s.term ?? ''); };
  const onSaveSearch = () => { saveSearch({ term: text, filters, intent, area: areaKey }).then(refreshSaved); };
  const pickCategory = (c) => { setIntent(null); setFilters((f) => ({ ...f, category: c })); };
  const resetAll = () => { setRaw(''); setText(''); setIntent(null); setAreaKey(null); setFilters(DEFAULT_FILTERS); };

  const savedLabel = (s) => [
    s.term || null,
    s.intent ? t(`srch.i_${s.intent}`) : null,
    s.area ? areaName(areas.find((a) => a.key === s.area), language) || null : null,
    s.filters?.kind && s.filters.kind !== 'all' ? t(`srch.k_${s.filters.kind}`) : null,
    s.filters?.category && s.filters.category !== 'all' ? catText(s.filters.category, t) : null,
    s.filters?.sort && s.filters.sort !== 'relevance' ? t(`srch.s_${s.filters.sort}`) : null,
  ].filter(Boolean).join(' · ') || t('srch.all');

  const intentRow = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.intentStrip} contentContainerStyle={styles.intentContent}>
      {INTENTS.map((i) => (
        <Chip key={i.key} label={t(`srch.i_${i.key}`)} selected={intent === i.key}
          onPress={() => { setIntent(intent === i.key ? null : i.key); if (i.near && !coords) requestLocation?.(); }} />
      ))}
    </ScrollView>
  );

  const planHere = () => (area
    ? navigation.navigate('Now', { lat: area.lat, lng: area.lng, label: areaName(area, language) })
    : navigation.navigate('Now'));

  const contextBar = active && !peopleOnly ? (
    <View style={styles.contextBar}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {area ? <AppText variant="label" color={colors.textHi}>{t('srch.aroundArea', { area: areaName(area, language), km: (AREA_RADIUS_M / 1000).toLocaleString(language) })}</AppText> : null}
        {it?.openNow ? <AppText variant="caption" color={colors.textMute}>{t('srch.openNote')}</AppText> : null}
        {nearMissing ? (
          <Pressable onPress={() => requestLocation?.()} accessibilityRole="button" hitSlop={6}>
            <AppText variant="label" color={colors.accent2}>{t('srch.nearNeedsLoc')} {t('srch.useLocation')}</AppText>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.seg} accessibilityRole="tablist">
        {['list', 'map'].map((v) => (
          <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" aria-selected={view === v} style={[styles.segItem, view === v && styles.segItemOn]}>
            <Icon name={v === 'list' ? 'grid' : 'map'} size={14} color={view === v ? colors.onMark : colors.textLo} />
            <AppText variant="label" color={view === v ? colors.onMark : colors.textLo}>{t(`srch.${v}`)}</AppText>
          </Pressable>
        ))}
      </View>
      {(area || coords) ? (
        <Pressable onPress={planHere} accessibilityRole="button" style={styles.planBtn} hitSlop={4}>
          <Icon name="clock" size={14} color={colors.accent} />
          <AppText variant="label" color={colors.accent}>{area ? t('srch.planHere') : t('srch.planNear')}</AppText>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  const results = peopleOnly ? (
    people.length === 0 && text.length >= 2 ? (
      // Deliberately not "no such person": only discoverable profiles appear.
      <AppText variant="body" color={colors.textLo} style={[styles.hint, { paddingHorizontal: space.base }]}>{t('srch.noPeople', { q: text })}</AppText>
    ) : null
  ) : view === 'map' ? (
    <View style={styles.mapBox}>
      <ExploreMap items={mapItems} center={area ? { lat: area.lat, lng: area.lng } : coords ?? null} radiusM={area ? AREA_RADIUS_M : 3000}
        onOpenItem={onPressItem} />
    </View>
  ) : (
    <DiscoveryList query={query} onPressItem={onPressItem} enableAddToTrip filterItems={filterItems}
      emptyText={text.length >= 2 ? t('srch.noResults', { q: text }) : t('srch.noResultsHere')} />
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.searchBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('srch.back')}>
          <Icon name="back" size={26} color={colors.textHi} />
        </TouchableOpacity>
        <View style={[styles.inputWrap, focused && styles.inputWrapOn]}>
          <TextInput
            dataSet={{ bare: 'true' }}
            style={[styles.input, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]}
            placeholder={t('srch.ph')}
            accessibilityLabel={t('srch.ph')}
            placeholderTextColor={colors.textMute}
            value={raw}
            onChangeText={setRaw}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus={!asked}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => runTerm(raw)}
          />
          {raw || active ? (
            <TouchableOpacity style={TAP} onPress={resetAll} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('srch.clear')}>
              <Icon name="close" size={18} color={colors.textLo} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity accessibilityRole="button" style={TAP} onPress={voice.start} hitSlop={10} accessibilityLabel={t('srch.voice')}>
              <Icon name="mic" size={19} color={colors.textLo} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.toolRow}>
        <TouchableOpacity accessibilityRole="button" style={[styles.filterBtn, filterCount > 0 && styles.filterBtnOn]} onPress={() => setFilterOpen(true)}>
          <Icon name="settings" size={16} color={filterCount ? colors.accent2 : colors.textLo} />
          <AppText variant="label" color={filterCount ? colors.accent2 : colors.textLo}>
            {t('srch.filters')}{filterCount ? ` (${filterCount})` : ''}
          </AppText>
        </TouchableOpacity>
        {area ? <Chip label={areaName(area, language)} selected onPress={() => setAreaKey(null)} /> : null}
        <View style={{ flex: 1 }} />
        {active ? (
          <TouchableOpacity accessibilityRole="button" style={styles.saveBtn} onPress={onSaveSearch} hitSlop={8} accessibilityLabel={t('srch.saveA11y')}>
            <Icon name="bookmark" size={16} color={colors.textLo} />
            <AppText variant="meta" color={colors.textLo}>{t('srch.save')}</AppText>
          </TouchableOpacity>
        ) : null}
      </View>

      {wish ? null : intentRow}

      {active ? (
        <>
          {suggestions.length > 0 && text.length >= 2 && (!(wish && wish.concepts > 1) || suggestions.some((s) => fold(s.title) === fold(text))) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.suggestStrip} contentContainerStyle={styles.suggestContent}>
              {suggestions.slice(0, 6).map((s) => (
                <TouchableOpacity key={`${s.kind}-${s.id}`} style={styles.suggestPill} onPress={() => onPressItem(s)} accessibilityRole="link">
                  <Icon name="search" size={13} color={colors.textMute} />
                  <AppText variant="label" numberOfLines={1} style={styles.suggestText}>{s.title}</AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          {showPeople && !wish && people.length > 0 ? (
            <View style={styles.peopleWrap}>
              <AppText variant="meta" color={colors.textMute} style={styles.sectionLabel}>{t('srch.people')}</AppText>
              {people.map((u) => (
                <TouchableOpacity key={u.id} style={styles.personRow} onPress={() => navigation.navigate('PublicProfile', { userId: u.id })} activeOpacity={0.75} accessibilityRole="link">
                  <Avatar url={u.avatarUrl} name={u.name} size={40} />
                  <AppText variant="bodySemi" numberOfLines={1} style={styles.personName}>{u.name ?? t('srch.explorer')}</AppText>
                  <Icon name="forward" size={18} color={colors.textMute} />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {wish ? null : contextBar}
          {wish ? (
            <WishResults u={wish} chips={wishChips(wish, { t, language, market, area: wishArea })} state={answer} market={market} now={now} coords={coords} navigation={navigation} onPressItem={onPressItem} onLocate={() => requestLocation?.()}
              onDrop={(k) => { if (added.has(k)) setAdded(new Set([...added].filter((x) => x !== k))); else setDropped(new Set([...dropped, k])); }} onToggle={(k) => setAdded(new Set([...added, k]))} onExact={() => setExact(text)} />
          ) : results}
        </>
      ) : (
        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
          {areas.length > 0 && (
            <>
              <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('srch.areas')}</AppText>
              <View style={styles.catWrap}>
                {areas.map((a) => (
                  <Pressable key={a.key} onPress={() => setAreaKey(a.key)} accessibilityRole="button"
                    accessibilityLabel={`${areaName(a, language)}, ${t('srch.areaPlaces', { n: a.count })}`}
                    style={({ pressed }) => [styles.areaChip, pressed && { opacity: 0.8 }]}>
                    <AppText variant="label" color={colors.textHi}>{areaName(a, language)}</AppText>
                    <AppText variant="caption" color={colors.textMute}>{t('srch.areaPlaces', { n: a.count })}</AppText>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {saved.length > 0 && (
            <>
              <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('srch.savedSearches')}</AppText>
              {saved.map((s) => (
                <View key={s.id} style={styles.savedRow}>
                  <TouchableOpacity style={styles.savedMain} onPress={() => applySaved(s)} accessibilityRole="button">
                    <Icon name="bookmark" size={16} color={colors.accent2} fill />
                    <AppText variant="bodyLg" numberOfLines={1} style={{ flex: 1 }}>{savedLabel(s)}</AppText>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => removeSavedSearch(s.id).then(refreshSaved)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('srch.removeSaved')}>
                    <Icon name="close" size={16} color={colors.textMute} />
                  </TouchableOpacity>
                </View>
              ))}
            </>
          )}

          {recent.length > 0 && (
            <>
              <View style={styles.recentHeader}>
                <AppText variant="heading" accessibilityRole="header">{t('srch.recent')}</AppText>
                <TouchableOpacity onPress={() => clearRecentSearches().then(() => setRecent([]))} accessibilityRole="button">
                  <AppText variant="label" color={colors.accent2}>{t('srch.clearRecent')}</AppText>
                </TouchableOpacity>
              </View>
              {recent.map((term) => (
                <TouchableOpacity key={term} style={styles.recentRow} onPress={() => runTerm(term)} accessibilityRole="button">
                  <Icon name="clock" size={16} color={colors.textMute} />
                  <AppText variant="bodyLg">{term}</AppText>
                </TouchableOpacity>
              ))}
            </>
          )}

          {facets.length > 0 && (
            <>
              <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('srch.browseCat')}</AppText>
              {isDesktop ? (
                <View style={styles.catGrid}>
                  {facets.map(({ category: c, count }) => (
                    <Pressable key={c} onPress={() => pickCategory(c)}
                      accessibilityRole="button" accessibilityLabel={`${catText(c, t)}, ${t('srch.listings', { n: count })}`}
                      style={({ hovered }) => [styles.catTile, { borderStartColor: CATEGORY_COLORS[c] ?? CATEGORY_COLORS.other }, hovered && styles.catTileOn]}>
                      <AppText variant="bodySemi">{catText(c, t)}</AppText>
                      <AppText variant="caption" color={colors.textMute}>{t('srch.listings', { n: count })}</AppText>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={styles.catWrap}>
                  {facets.map(({ category: c }) => (
                    <Chip key={c} label={catText(c, t)} tint={CATEGORY_COLORS[c]} onPress={() => pickCategory(c)} />
                  ))}
                </View>
              )}
            </>
          )}

          {saved.length === 0 && recent.length === 0 && facets.length === 0 && areas.length === 0 ? (
            <AppText variant="body" color={colors.textLo} style={styles.hint}>{t('srch.hint')}</AppText>
          ) : null}
        </ScrollView>
      )}

      <SearchFilterSheet visible={filterOpen} filters={filters} facets={facets} hasLocation={!!coords || !!area} onApply={setFilters} onClose={() => setFilterOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  catTile: { width: 210, gap: 2, paddingVertical: space.md, paddingHorizontal: space.md, borderBottomWidth: 1, borderBottomColor: colors.line, borderStartWidth: 4 },
  catTileOn: { backgroundColor: colors.bgElevated2 },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  peopleWrap: { paddingHorizontal: space.base, paddingTop: space.sm },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  personName: { flex: 1 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.sm },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: 14, minHeight: 50 },
  inputWrapOn: { borderColor: colors.accent, borderWidth: 2, paddingHorizontal: 13 },
  input: { flex: 1, outlineStyle: 'none', paddingVertical: 10, fontSize: 16, fontFamily: fonts.body, color: colors.textHi },
  toolRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.base, paddingBottom: space.sm, gap: space.sm },
  filterBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: space.md, flexShrink: 1, minHeight: 40 },
  filterBtnOn: { borderColor: colors.accent2 },
  saveBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 7, paddingHorizontal: space.sm, minHeight: 36 },
  intentStrip: { flexGrow: 0, maxHeight: 52 },
  intentContent: { paddingHorizontal: space.base, gap: space.sm, paddingBottom: space.sm, alignItems: 'center' },
  suggestStrip: { flexGrow: 0, maxHeight: 44 },
  suggestContent: { paddingHorizontal: space.base, gap: space.sm, paddingBottom: space.sm },
  suggestPill: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 220, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: space.md },
  suggestText: { flexShrink: 1 },
  contextBar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.base, paddingBottom: space.sm },
  seg: { flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  segItem: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.sm, minHeight: 32 },
  segItemOn: { backgroundColor: colors.mark },
  planBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, minHeight: 32 },
  mapBox: { flex: 1, marginHorizontal: space.base, marginBottom: space.base, borderRadius: radius.sm, overflow: 'hidden', minHeight: 360 },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: space.base, paddingTop: space.xs, paddingBottom: space.xxl },
  sectionLabel: { marginTop: space.base, marginBottom: space.sm },
  areaChip: { paddingVertical: 8, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, gap: 1, minHeight: 44, justifyContent: 'center' },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  savedMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.base, marginBottom: space.sm },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  hint: { lineHeight: 21, marginTop: space.md },
});
