import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useLocation } from '../providers/LocationProvider';
import { discoveryService } from '../lib/discovery/services/discoveryService';
import { DiscoveryList } from '../components/discovery/DiscoveryList';
import { LazyShelf } from '../components/discovery/LazyShelf';
import { Shelf } from '../components/discovery/Shelf';
import { FeaturedHero } from '../components/discovery/FeaturedHero';
import { TasteShelf } from '../components/taste/TasteShelf';
import { VibeCollections } from '../components/discovery/VibeCollections';
import { InlineDrop } from '../components/discovery/InlineDrop';
import { BlueprintShelf } from '../components/coordination/BlueprintShelf';
import { RadarTeaserCard } from '../components/radar/RadarTeaserCard';
import { RightNowPanel } from '../components/moment/RightNowPanel';
import { MerchPromoCard } from '../components/merch/MerchPromoCard';
import { TravelersRow } from '../components/social/TravelersRow';
import { BrandLogo } from '../components/common/BrandLogo';
import { getSeason } from '../lib/discovery/seasons';
import { useUnreadCount } from '../lib/notifications/hooks';
import { useActiveTravelers, useSuggestedExplorers } from '../lib/social/hooks';
import { MARKETS, marketLabel as localMarketLabel } from '../lib/markets';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { Sheet } from '../components/ui/Sheet';
import { useDiscovery } from '../lib/discovery/hooks/useDiscovery';
import { WelcomeIntro } from '../components/discovery/WelcomeIntro';
import { useLocale } from '../providers/LocaleProvider';

const ADMIN_LINKS = [
  ['Add listing', 'ParseListingTest'],
  ['Import', 'ImportPlaces'],
  ['Content Review', 'Inbox'],
  ['Manage', 'Manage'],
  ['Drops', 'CreateDrop'],
  ['Merch', 'MerchManager'],
  ['Orders', 'MerchOrders'],
  ['Seed', 'SeedVenues'],
  ['Harvest', 'Harvest'],
  ['Ingest Reel', 'AdminIngest'],
];

// Country-first location label per market (item: users must always see which COUNTRY
// they're exploring). Tapping the chip opens Settings, where the market is changed.
const COUNTRY = {
  ZW: { flag: '🇿🇼', country: 'Zimbabwe', city: 'Harare' },
  DZ: { flag: '🇩🇿', country: 'Algeria', city: 'Algiers' },
};
// Place names in the reader's language (the welcome and the location chip).
const COUNTRY_L10N = {
  fr: { ZW: { country: 'Zimbabwe', city: 'Harare' }, DZ: { country: 'Algérie', city: 'Alger' } },
  ar: { ZW: { country: 'زيمبابوي', city: 'هراري' }, DZ: { country: 'الجزائر', city: 'الجزائر العاصمة' } },
};

// Discover's top chips are LIVE FILTERS for the feed below (they no longer navigate to
// a separate page). `null` key = All (shows the full curated experience); every other
// key swaps the main list to a single filtered query and hides the curated shelves.
const FILTERS = [
  { key: 'all', label: 'discover.chipAll' },
  { key: 'trending', label: 'discover.chipTrending' },
  { key: 'nightlife', label: 'discover.chipNightlife' },
  { key: 'restaurant', label: 'discover.chipFood' },
  { key: 'tonight', label: 'discover.chipTonight' },
];

// Time-of-day copy, from the DEVICE's local clock. Morning 05:00-11:59, afternoon
// 12:00-16:59, evening/night 17:00-04:59 (so the small hours still read "tonight").
function dayPart(now = new Date()) {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return { key: 'morning', greeting: 'discover.morning', subtitle: 'discover.morningSub' };
  if (hour >= 12 && hour < 17) return { key: 'afternoon', greeting: 'discover.afternoon', subtitle: 'discover.afternoonSub' };
  return { key: 'evening', greeting: 'discover.evening', subtitle: 'discover.eveningSub' };
}

function firstNameOf(session) {
  const meta = session?.user?.user_metadata ?? {};
  return String(meta.full_name || meta.name || meta.given_name || '').trim().split(/\s+/)[0] || '';
}

// Discover — "the home screen for going out". A hero header (greeting, search, quick
// filters, quick actions, Featured Today) over the curated shelf stack. Motion is used
// sparingly: only Featured Today auto-advances; every row below is a static swipe row.
export default function BrowseShelvesScreen({ navigation }) {
  const { market, setMarket, needsOnboarding } = useMarket();
  const { session, profile } = useSession();
  const { coords } = useLocation();
  const { data: unread = 0 } = useUnreadCount(session?.user?.id ?? null);
  const userId = session?.user?.id ?? null;
  const [adminOpen, setAdminOpen] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false); // country picker sheet
  const [filter, setFilter] = useState('all'); // active feed filter (see FILTERS)

  // Greeting copy re-evaluates on every focus AND on a slow tick while focused, so a
  // screen left open across a boundary (or across midnight) never shows stale text.
  const [part, setPart] = useState(dayPart);
  useFocusEffect(
    useCallback(() => {
      const sync = () => setPart((prev) => {
        const next = dayPart();
        return next.key === prev.key ? prev : next; // no-op re-render when unchanged
      });
      sync();
      const id = setInterval(sync, 60_000);
      return () => clearInterval(id);
    }, []),
  );
  const firstName = firstNameOf(session);

  const isAdmin = !!(session && profile?.is_admin);
  const { language, t } = useLocale();
  const basePlace = COUNTRY[market] ?? COUNTRY.DZ;
  const place = { ...basePlace, ...(COUNTRY_L10N[language]?.[market] ?? {}) };
  const marketLabel = place.country;
  // Two sources, deliberately ordered.
  //
  // suggested_explorers() surfaces people you have a REAL connection to — a shared
  // outing, the same venue, the same kind of place — and every row carries the reason.
  // It respects profile_visibility, blocks, mutes, and who you already follow, all
  // server-side.
  //
  // useActiveTravelers is the fallback for a cold graph: on a young account with no
  // shared history there is nothing to suggest, and an empty row is worse than a
  // reason-less one. It is the pre-existing heuristic (authors of recent reviews) and is
  // kept rather than deleted precisely for that case.
  const { data: suggested = [] } = useSuggestedExplorers(market, !!userId);
  const { data: travelers = [] } = useActiveTravelers(market, userId);
  const explorers = suggested.length ? suggested : travelers;
  const explorersAreReasoned = suggested.length > 0;
  const onPressItem = useCallback(
    (item) => navigation.navigate('ListingDetail', { item }),
    [navigation],
  );

  const mainQuery = useMemo(() => discoveryService.feed({ market, categories: null }), [market]);
  const nearbyQuery = useMemo(() => discoveryService.nearby({ market, near: coords }), [market, coords]);
  const trendingQuery = useMemo(() => discoveryService.trending({ market }), [market]);
  const newestQuery = useMemo(() => discoveryService.newest({ market }), [market]);
  const weekendQuery = useMemo(() => discoveryService.weekend({ market }), [market]);
  const featuredQuery = useMemo(() => discoveryService.featured({ market }), [market]);
  const topRatedQuery = useMemo(() => discoveryService.topRated({ market }), [market]);
  const gemsQuery = useMemo(() => discoveryService.hiddenGems({ market }), [market]);
  const todayQuery = useMemo(() => discoveryService.today({ market }), [market]);
  const season = useMemo(() => getSeason(market), [market]);
  const seasonalQuery = useMemo(
    () => discoveryService.seasonal({ market, categories: season.categories }),
    [market, season],
  );

  // Which query the main list renders, driven by the active top-chip filter. `all`
  // shows the general feed under the full curated header; the rest are single filtered
  // lists (category feeds, trending, or tonight's events).
  const activeQuery = useMemo(() => {
    switch (filter) {
      case 'trending': return trendingQuery;
      case 'tonight': return weekendQuery;
      case 'nightlife': return discoveryService.feed({ market, categories: ['nightlife'] });
      case 'restaurant': return discoveryService.feed({ market, categories: ['restaurant'] });
      default: return mainQuery;
    }
  }, [filter, market, trendingQuery, weekendQuery, mainQuery]);
  const isAll = filter === 'all';
  // Same cached query DiscoveryList renders (no extra request). When the catalog can't be
  // reached at all, the Featured spotlight would be an empty frame under a live heading;
  // hide it so the list's "Couldn't load places" + Retry sits right under the controls.
  const { isError: feedDown, items: feedItems } = useDiscovery(activeQuery);
  const catalogUnreachable = feedDown && !(feedItems?.length);
  const { isDesktop, gutter, contentW } = useLayout();
  // Desktop masthead: the spotlight takes ~56% of the width, the controls the rest.
  const heroW = Math.round(Math.min(contentW, 1500) * 0.56);

  // User-facing shortcuts. Admin gets Add Place; everyone else gets Saved in that slot.
  // The AI planner has its own prominent pill in the greeting row, so it's not repeated
  // here; the Map card is the single map entry point now that the Map tab is gone.
  const quickActions = [
    isAdmin
      ? { icon: 'plus', label: 'Add Place', onPress: () => navigation.navigate('ParseListingTest') }
      : { icon: 'bookmark', label: t('discover.quickSaved'), onPress: () => navigation.navigate('SavedTab') },
    { icon: 'directions', label: t('discover.quickOutings'), onPress: () => navigation.navigate('TripsTab') },
    { icon: 'calendar', label: t('discover.quickEvents'), onPress: () => navigation.navigate('DailyPulse') },
    { icon: 'pin', label: t('discover.quickMap'), onPress: () => navigation.navigate('Nearby', { initialView: 'map' }) },
  ];

  // Header pieces, composed differently per form factor: phones stack them in one
  // thumb-friendly column; desktop sets them as a two-column masthead with the
  // featured spotlight beside the controls instead of below them.
  const topBarEl = (
    <>
      {/* Top bar — country context (tap → Settings to switch market) + notifications.
          Country is shown first so users always know which country they're exploring. */}
      <View style={styles.topBar}>
        {/* Brand mark sits with the country control so the bar stays a two-child
            space-between; the mark is the fixed anchor, the country label shrinks. */}
        <View style={styles.topBarLeft}>
          <BrandLogo variant="symbol" size="md" />
          <TouchableOpacity accessibilityRole="button" style={styles.locBtn} onPress={() => setCountryOpen(true)} activeOpacity={0.7} accessibilityLabel={t('discover.exploringA11y', { country: place.country })}>
            <AppText variant="label" style={styles.flag}>{place.flag}</AppText>
            <AppText variant="label" color={colors.textHi}>{place.country}</AppText>
            <AppText variant="caption" color={colors.textLo}>· {place.city}</AppText>
            <Icon name="chevronDown" size={14} color={colors.textLo} />
          </TouchableOpacity>
        </View>
        {session && (
          <TouchableOpacity accessibilityRole="button" style={styles.bellBtn} onPress={() => navigation.navigate('Notifications')} activeOpacity={0.7} accessibilityLabel={t('discover.notifications')}>
            <Icon name="bell" size={20} color={colors.textHi} />
            {unread > 0 && (
              <View style={styles.badge}><AppText variant="caption" color="#fff">{unread > 99 ? '99+' : unread}</AppText></View>
            )}
          </TouchableOpacity>
        )}
      </View>

    </>
  );
  const greetEl = (
    <>
      {/* Greeting + the AI shortcut. */}
      <View style={styles.greetRow}>
        <View style={styles.greetText}>
          <AppText variant="display" style={styles.greeting}>{t(part.greeting)}{firstName ? `, ${firstName}` : ''}{'\u00A0'}👋</AppText>
          <AppText variant="body" color={colors.textLo}>{t(part.subtitle)}</AppText>
        </View>
        <TouchableOpacity accessibilityRole="button" style={styles.aiPill} onPress={() => navigation.navigate('Architect')} activeOpacity={0.85} accessibilityLabel={t('discover.planA11y')}>
          <Icon name="spark" size={15} color={colors.accent} fill />
          <AppText variant="label" color={colors.accent}>{t('discover.plan')}</AppText>
        </TouchableOpacity>
      </View>

    </>
  );
  const searchEl = (
    <>
      {/* Search. */}
      <View style={styles.searchRow}>
        <TouchableOpacity style={styles.searchBox} onPress={() => navigation.navigate('Search')} activeOpacity={0.7}>
          <Icon name="search" size={17} color={colors.textMute} />
          <AppText variant="body" color={colors.textMute}>{t('discover.searchPh')}</AppText>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={styles.iconBtn} onPress={() => navigation.navigate('Search')} activeOpacity={0.7} accessibilityLabel={t('discover.filters')}>
          <Icon name="settings" size={19} color={colors.textHi} />
        </TouchableOpacity>
      </View>

    </>
  );
  const chipsEl = (
    <>
      {/* Live filters — tap to filter the feed below in place (no page change). "All"
          restores the full curated experience; the rest swap in a single filtered list. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={t(f.label)} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>

    </>
  );
  const quickEl = (
    <>
      {/* Quick actions. */}
      <View style={styles.quickRow}>
        {quickActions.map((qa) => (
          <TouchableOpacity key={qa.label} style={styles.quickCard} onPress={qa.onPress} activeOpacity={0.85}>
            <Icon name={qa.icon} size={23} color={colors.accent} />
            <AppText variant="label" color={colors.textHi} style={styles.quickLabel}>{qa.label}</AppText>
          </TouchableOpacity>
        ))}
      </View>

    </>
  );
  const adminEl = (
    <>
      {/* Admin tools (admins only) — collapsed behind one chip so they don't clutter
          the home screen; tap Admin to reveal the full tool row. */}
      {isAdmin && (
        <View style={styles.adminWrap}>
          <TouchableOpacity style={styles.adminToggle} onPress={() => setAdminOpen((v) => !v)} activeOpacity={0.7}>
            <Icon name="settings" size={15} color={colors.textLo} />
            <AppText variant="label" color={colors.textLo}>Admin</AppText>
            <Icon name={adminOpen ? 'chevronUp' : 'chevronDown'} size={14} color={colors.textLo} />
          </TouchableOpacity>
          {adminOpen && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.adminBar} contentContainerStyle={styles.adminBarContent}>
              {ADMIN_LINKS.map(([label, screen]) => (
                <TouchableOpacity key={screen} style={styles.adminChip} onPress={() => navigation.navigate(screen)}>
                  <AppText variant="label" color={colors.textLo}>{label}</AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

    </>
  );
  const featuredEl = isAll && !catalogUnreachable ? (
    <>
          {/* Featured Today — today's live events (falls back to featured venues). */}
          <View style={styles.sectionHead}>
            <AppText variant="title" style={styles.sectionTitle}>{t('discover.featuredToday')}</AppText>
            <TouchableOpacity onPress={() => navigation.navigate('DailyPulse')} hitSlop={8}>
              <AppText variant="label" color={colors.accent2}>{t('discover.seeAll')}</AppText>
            </TouchableOpacity>
          </View>
          <FeaturedHero query={todayQuery} fallbackQuery={featuredQuery} onPressItem={onPressItem} containerWidth={isDesktop ? heroW : undefined} maxHeight={isDesktop ? 400 : undefined} />

    </>
  ) : null;

  // First visit (guest, nothing chosen yet): a welcome with three real entry points
  // instead of the old country gate. Any choice, or "Got it", remembers the visit.
  const showWelcome = needsOnboarding && !session;
  const rememberVisit = () => setMarket(market);
  const welcomeEl = showWelcome ? (
    <WelcomeIntro
      marketLabel={place.city ?? marketLabel}
      countryLabel={marketLabel}
      onAction={(route) => { rememberVisit(); navigation.navigate(route); }}
      onChangeCountry={() => setCountryOpen(true)}
      onDismiss={rememberVisit}
    />
  ) : null;

  const listHeader = (
    <View style={styles.hero}>
      {isDesktop ? (
        <View style={[styles.masthead, { paddingHorizontal: gutter - space.base }]}>
          <View style={styles.mastLeft}>
            {topBarEl}{welcomeEl ?? greetEl}{searchEl}{chipsEl}{quickEl}{adminEl}
            {isAll ? <RadarTeaserCard onPress={() => navigation.navigate('Radar')} style={{ marginTop: space.sm }} /> : null}
          </View>
          {featuredEl ? <View style={{ width: heroW }}>{featuredEl}</View> : null}
        </View>
      ) : (
        <>
          {topBarEl}{welcomeEl ?? greetEl}{searchEl}{chipsEl}{quickEl}{adminEl}
          {featuredEl}
        </>
      )}
      {/* Curated experience — shown ONLY in the "All" view. Any active filter collapses
          the header to the chrome above and lets the filtered list below do the talking.
          Left out when the catalog can't be reached: every shelf would be an empty frame. */}
      {isAll && !catalogUnreachable && (
        <>
          {/* People you may want to explore WITH — each card states why, when we know.
              Falls back to recently-active members when the graph has nothing to go on. */}
          <TravelersRow
            travelers={explorers}
            viewerId={userId}
            title={explorersAreReasoned ? t('discover.exploreWith') : t('discover.travelersNearby')}
            subtitle={explorersAreReasoned ? t('discover.shareSomething') : t('discover.activeIn', { country: place.country })}
            onOpenProfile={(id) => navigation.navigate('PublicProfile', { userId: id })}
            onRequireAuth={() => navigation.navigate('SignIn')}
          />

      {/* Curated shelves. Only Daily Pulse mounts eagerly; the rest lazy-mount near the fold. */}
      <View style={styles.shelves}>
        <RightNowPanel market={market} onPressItem={onPressItem} onPlan={() => navigation.navigate('Now')} />
        <Shelf
          title={t('discover.dailyPulse')}
          subtitle={t('discover.happeningTonight')}
          query={weekendQuery}
          onPressItem={onPressItem}
          onSeeAll={() => navigation.navigate('DailyPulse')}
        />

        <LazyShelf estHeight={260}><InlineDrop market={market} /></LazyShelf>
        <LazyShelf><Shelf title={t('discover.premium')} subtitle={t('discover.premiumSub')} query={topRatedQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf estHeight={220}><MerchPromoCard market={market} onPress={() => navigation.navigate('Merch')} /></LazyShelf>

        {/* For you: guests and members, from what they really save, plan and open (lib/taste). */}
        <LazyShelf><TasteShelf market={market} coords={coords} onPressItem={onPressItem} /></LazyShelf>
        {coords && (
          <LazyShelf>
            <Shelf title={t('discover.aroundYou')} subtitle={t('discover.shortWalk')} query={nearbyQuery} onPressItem={onPressItem} onSeeAll={() => navigation.navigate('Nearby')} />
          </LazyShelf>
        )}

        {/* Trending — tall Netflix-style posters. */}
        <LazyShelf estHeight={320}><Shelf title={t('discover.trendingWeekend')} subtitle={t('discover.popularNow')} query={trendingQuery} variant="poster" onPressItem={onPressItem} /></LazyShelf>

        {!isDesktop ? <LazyShelf estHeight={160}><RadarTeaserCard onPress={() => navigation.navigate('Radar')} /></LazyShelf> : null}

        <LazyShelf><Shelf title={t('discover.hiddenGems')} subtitle={t('discover.underrated')} query={gemsQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf><Shelf title={t(`discover.${season.key}`)} subtitle={t(`discover.${season.key}Sub`)} query={seasonalQuery} onPressItem={onPressItem} /></LazyShelf>

        {/* Recently Added — compact cards with a NEW badge. */}
        <LazyShelf estHeight={240}><Shelf title={t('discover.recentlyAdded')} subtitle={t('discover.justAdded')} query={newestQuery} variant="new" onPressItem={onPressItem} /></LazyShelf>

        {/* Explore by Vibe — mood collections replacing the old category rail. */}
        <LazyShelf estHeight={150}>
          <View style={styles.vibeWrap}>
            <View style={styles.sectionHead}>
              <AppText variant="title" style={styles.sectionTitle}>{t('discover.byVibe')}</AppText>
            </View>
            <VibeCollections onPick={(category) => navigation.navigate('Feed', { category })} />
          </View>
        </LazyShelf>

        <LazyShelf estHeight={220}><BlueprintShelf navigation={navigation} /></LazyShelf>
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('discover.allExperiences')}</AppText>
      </View>
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <DiscoveryList
        query={activeQuery}
        onPressItem={onPressItem}
        ListHeaderComponent={listHeader}
        enableAddToTrip
        lazyShelves
        emptyText={isAll ? t('discover.emptyAll', { place: marketLabel }) : t('discover.emptyFilter')}
      />

      {/* Lightweight country switch — swap the whole catalog without leaving Discover. */}
      <Sheet visible={countryOpen} onClose={() => setCountryOpen(false)} title={t('discover.chooseCountry')} avoidKeyboard={false}>
        {MARKETS.map((m) => {
          const selected = market === m.code;
          return (
            <TouchableOpacity accessibilityRole="button"
              key={m.code}
              style={styles.countryRow}
              disabled={!m.live}
              activeOpacity={0.7}
              onPress={() => { setMarket(m.code); setCountryOpen(false); }}
              accessibilityLabel={m.live ? t('discover.switchTo', { country: localMarketLabel(m.code, language) }) : t('discover.soonA11y', { country: localMarketLabel(m.code, language) })}
            >
              <AppText style={styles.countryFlag}>{m.flag}</AppText>
              <AppText variant="bodyMed" color={m.live ? colors.textHi : colors.textMute} style={styles.countryLabel}>{localMarketLabel(m.code, language)}</AppText>
              {!m.live ? (
                <AppText variant="caption" color={colors.textMute}>{t('discover.comingSoon')}</AppText>
              ) : selected ? (
                <Icon name="check" size={20} color={colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  hero: { paddingTop: space.sm },
  masthead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.lg, paddingTop: space.lg, marginBottom: space.xl },
  mastLeft: { flex: 1, minWidth: 0, paddingTop: space.sm },

  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, marginBottom: space.md },
  topBarLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  locBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingRight: 4, flexShrink: 1 },
  flag: { fontSize: 16 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12 },
  countryFlag: { fontSize: 24 },
  countryLabel: { flex: 1 },
  bellBtn: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },

  greetRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md, paddingHorizontal: space.base, marginBottom: space.base },
  greetText: { flex: 1 },
  greeting: { fontSize: 30, lineHeight: 36, marginBottom: 2 },
  aiPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.accent, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },

  searchRow: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.base, marginBottom: space.md },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12 },
  iconBtn: { width: 48, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },

  chipScroll: { flexGrow: 0, marginBottom: space.md },
  chipScrollContent: { paddingHorizontal: space.base, gap: space.sm, alignItems: 'center' },

  quickRow: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.base, marginBottom: space.lg },
  quickCard: { flex: 1, height: 84, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 8 },
  quickLabel: { textAlign: 'center' },

  adminWrap: { marginBottom: space.md },
  adminToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginHorizontal: space.base, marginBottom: space.sm, paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  adminBar: { flexGrow: 0, height: 36 },
  adminBarContent: { paddingHorizontal: space.base, gap: space.sm, alignItems: 'center' },
  adminChip: { paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, marginBottom: space.sm },
  sectionTitle: { fontSize: 20 },
  vibeWrap: { marginBottom: space.lg },

  shelves: { marginTop: space.lg },
  sectionLabel: { paddingHorizontal: space.base, marginTop: space.xs, marginBottom: space.xs },
});
