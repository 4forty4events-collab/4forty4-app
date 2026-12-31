import React, { useCallback, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, TouchableOpacity, StyleSheet } from 'react-native';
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
import { CityShelf } from '../components/discovery/CityShelf';
import { VibeCollections } from '../components/discovery/VibeCollections';
import { ComingUp } from '../components/events/ComingUp';
import { TripMakers } from '../components/organisers/TripMakers';
import { InlineDrop } from '../components/discovery/InlineDrop';
import { OpenOutings } from '../components/coordination/OpenOutings';
import { BlueprintShelf } from '../components/coordination/BlueprintShelf';
import { RadarTeaserCard } from '../components/radar/RadarTeaserCard';
import { RightNowPanel } from '../components/moment/RightNowPanel';
import { MerchPromoCard } from '../components/merch/MerchPromoCard';
import { TravelersRow } from '../components/social/TravelersRow';
import { BrandLogo } from '../components/common/BrandLogo';
import { getSeason } from '../lib/discovery/seasons';
import { useUnreadCount } from '../lib/notifications/hooks';
import { useActiveTravelers, useSuggestedExplorers } from '../lib/social/hooks';
import { useAllUnread } from '../lib/social/groupHooks';
import { MARKETS, marketLabel as localMarketLabel } from '../lib/markets';
import { AppText, colors, space, radius, useLayout } from '../lib/theme';
import { Chip } from '../components/ui/Chip';
import { UnreadBadge } from '../components/ui/UnreadBadge';
import { Icon } from '../components/ui/Icon';
import { Sheet } from '../components/ui/Sheet';
import { useDiscovery } from '../lib/discovery/hooks/useDiscovery';
import { useMarketClock } from '../lib/moment/hooks';
import { WelcomeIntro } from '../components/discovery/WelcomeIntro';
import { useLocale } from '../providers/LocaleProvider';

const ADMIN_LINKS = [
  ['Add listing', 'ParseListingTest'],
  ['Find events', 'FindEvents'],
  ['Agencies', 'Agencies'],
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
  { key: 'today', label: 'discover.chipToday' },
  { key: 'outdoor', label: 'discover.chipOutdoor' },
  { key: 'culture', label: 'discover.chipCulture' },
  { key: 'fun', label: 'discover.chipFun' },
  { key: 'restaurant', label: 'discover.chipFood' },
  { key: 'nightlife', label: 'discover.chipNightlife' },
  { key: 'trending', label: 'discover.chipTrending' },
];
// What each kind of day out means in the catalogue, best known first.
const KINDS = { outdoor: ['outdoor'], culture: ['culture', 'tourism'], fun: ['entertainment', 'sports'], restaurant: ['restaurant', 'cafe'], nightlife: ['nightlife'] };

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
  const dmUnread = useAllUnread(session?.user?.id ?? null);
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
  const { data: suggested = [], isFetched: suggestedFetched } = useSuggestedExplorers(market, !!userId);
  // Only asked for once suggestions came back empty (or there is no account to suggest
  // for): it was three extra start-up requests on every Discover visit.
  const { data: travelers = [] } = useActiveTravelers(market, userId, !userId || (suggestedFetched && suggested.length === 0));
  const explorers = suggested.length ? suggested : travelers;
  const explorersAreReasoned = suggested.length > 0;
  const onPressItem = useCallback(
    (item) => navigation.navigate('ListingDetail', { item }),
    [navigation],
  );

  const all = (list) => () => navigation.navigate('Places', { list });
  // From noon to nine the time-aware panel has its own "Around you"; this shelf takes the other hours.
  const hour = useMarketClock(market).getHours(); const nearShelf = coords && !(hour >= 12 && hour < 21);

  const mainQuery = useMemo(() => discoveryService.feed({ market, categories: null }), [market]);
  const nearbyQuery = useMemo(() => discoveryService.nearby({ market, near: coords }), [market, coords]);
  const trendingQuery = useMemo(() => discoveryService.trending({ market }), [market]);
  const outdoorQuery = useMemo(() => discoveryService.placesFor({ market, categories: KINDS.outdoor }), [market]);
  const cultureQuery = useMemo(() => discoveryService.placesFor({ market, categories: KINDS.culture }), [market]);
  const funQuery = useMemo(() => discoveryService.placesFor({ market, categories: KINDS.fun }), [market]);
  const featuredQuery = useMemo(() => discoveryService.featured({ market }), [market]);
  const gemsQuery = useMemo(() => discoveryService.hiddenGems({ market }), [market]);
  const todayQuery = useMemo(() => discoveryService.today({ market }), [market]);
  const season = useMemo(() => getSeason(market), [market]);
  const seasonalQuery = useMemo(
    () => discoveryService.seasonal({ market, categories: season.categories }),
    [market, season],
  );

  // Which query the main list renders, driven by the active top-chip filter. `all`
  // shows the general feed under the full curated header; the rest are single filtered
  // lists (a kind of day out, the most loved, or today's events).
  const activeQuery = useMemo(() => {
    switch (filter) {
      case 'trending': return trendingQuery;
      case 'today': return todayQuery;
      default: return KINDS[filter] ? discoveryService.placesFor({ market, categories: KINDS[filter] }) : mainQuery;
    }
  }, [filter, market, trendingQuery, todayQuery, mainQuery]);
  const isAll = filter === 'all';
  // Same cached query DiscoveryList renders (no extra request). When the catalog can't be
  // reached at all, the Featured spotlight would be an empty frame under a live heading;
  // hide it so the list's "Couldn't load places" + Retry sits right under the controls.
  const { isError: feedDown, items: feedItems } = useDiscovery(activeQuery);
  const catalogUnreachable = feedDown && !(feedItems?.length);
  const { isDesktop, gutter } = useLayout();

  // Four ways in, each said as the thing you came to do.
  const actions = [
    { key: 'goNow', icon: 'compass', go: () => navigation.navigate('Now') },
    { key: 'whatsOn', icon: 'ticket', go: () => navigation.navigate('DailyPulse') },
    { key: 'plan', icon: 'route', go: () => navigation.navigate('Architect') },
    { key: 'map', icon: 'map', go: () => navigation.navigate('Nearby', { initialView: 'map' }) },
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
          {isDesktop ? null : <BrandLogo variant="symbol" size="md" />}
          <TouchableOpacity accessibilityRole="button" style={styles.locBtn} onPress={() => setCountryOpen(true)} activeOpacity={0.7} accessibilityLabel={t('discover.exploringA11y', { country: place.country })}>
            <AppText variant="label" color={colors.textHi}>{place.country}</AppText>
            <AppText variant="caption" color={colors.textLo}>· {place.city}</AppText>
            <Icon name="chevronDown" size={14} color={colors.textLo} />
          </TouchableOpacity>
        </View>
        {session && (
          <TouchableOpacity accessibilityRole="button" style={styles.bellBtn} onPress={() => navigation.navigate('Notifications')} activeOpacity={0.7} accessibilityLabel={unread > 0 ? `${t('discover.notifications')}, ${t('nav.unread', { n: unread })}` : t('discover.notifications')}>
            <Icon name="bell" size={20} color={colors.textHi} />
            <UnreadBadge count={unread} />
          </TouchableOpacity>
        )}
        {session && !isDesktop && (
          <TouchableOpacity accessibilityRole="button" style={styles.bellBtn} onPress={() => navigation.navigate('Conversations')} activeOpacity={0.7} accessibilityLabel={dmUnread > 0 ? `${t('feed.messages')}, ${t('nav.unread', { n: dmUnread })}` : t('feed.messages')}>
            <Icon name="comment" size={20} color={colors.textHi} />
            <UnreadBadge count={dmUnread} />
          </TouchableOpacity>
        )}
      </View>

    </>
  );
  const greetEl = (
    <View style={styles.greet}>
      <AppText variant="body" color={colors.textLo}>{t(part.greeting)}{firstName ? `, ${firstName}` : ''}</AppText>
      <AppText variant="display" accessibilityRole="header" style={isDesktop && styles.headlineDesk}>{t('home.headline', { when: t(`home.${part.key}`), city: place.city })}</AppText>
    </View>
  );
  const searchEl = (
    <TouchableOpacity accessibilityRole="button" style={styles.searchBox} onPress={() => navigation.navigate('Search')} activeOpacity={0.7}>
      <Icon name="search" size={19} color={colors.textHi} />
      <AppText variant="body" color={colors.textLo} style={{ flex: 1 }} numberOfLines={1}>{t('home.search')}</AppText>
    </TouchableOpacity>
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
    <View style={[styles.actions, isDesktop && styles.actionsDesk]}>
      {actions.map((a) => (
        <Pressable key={a.key} onPress={a.go} accessibilityRole="button" style={({ pressed, hovered }) => [styles.action, isDesktop && styles.actionDesk, (pressed || hovered) && styles.actionOn]}>
          <Icon name={a.icon} size={22} color={colors.accent} />
          <View style={styles.actionWords}>
            <AppText variant="heading">{t(`home.${a.key}`)}</AppText>
            <AppText variant="meta" color={colors.textLo}>{t(`home.${a.key}B`)}</AppText>
          </View>
        </Pressable>
      ))}
    </View>
  );
  const adminEl = (
    <>
      {/* Admin tools (admins only) — collapsed behind one chip so they don't clutter
          the home screen; tap Admin to reveal the full tool row. */}
      {isAdmin && (
        <View style={styles.adminWrap}>
          <TouchableOpacity accessibilityRole="button" style={styles.adminToggle} onPress={() => setAdminOpen((v) => !v)} activeOpacity={0.7}>
            <Icon name="settings" size={15} color={colors.textLo} />
            <AppText variant="meta" color={colors.textLo}>Admin</AppText>
            <Icon name={adminOpen ? 'chevronUp' : 'chevronDown'} size={14} color={colors.textLo} />
          </TouchableOpacity>
          {adminOpen && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.adminBar} contentContainerStyle={styles.adminBarContent}>
              {ADMIN_LINKS.map(([label, screen]) => (
                <TouchableOpacity accessibilityRole="button" key={screen} style={styles.adminChip} onPress={() => navigation.navigate(screen)}>
                  <AppText variant="meta" color={colors.textLo}>{label}</AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

    </>
  );
  const featuredEl = isAll && !catalogUnreachable
    ? <FeaturedHero query={todayQuery} fallbackQuery={featuredQuery} onPressItem={onPressItem} wide={isDesktop} />
    : null;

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
        <View style={{ paddingHorizontal: gutter - space.base }}>
          {topBarEl}
          <View style={styles.masthead}>
            <View style={{ flex: 1 }}>{welcomeEl ?? greetEl}</View>
            {welcomeEl ? null : <View style={styles.mastSearch}>{searchEl}</View>}
          </View>
          {welcomeEl ? searchEl : quickEl}{adminEl}{chipsEl}
          <View style={{ paddingHorizontal: space.base }}>{featuredEl}</View>
        </View>
      ) : (
        <>
          {topBarEl}{welcomeEl ?? greetEl}{searchEl}{welcomeEl ? null : quickEl}{adminEl}{chipsEl}
          {featuredEl}
        </>
      )}
      {/* Curated experience — shown ONLY in the "All" view. Any active filter collapses
          the header to the chrome above and lets the filtered list below do the talking.
          Left out when the catalog can't be reached: every shelf would be an empty frame. */}
      {isAll && !catalogUnreachable && (
        <>
      {/* Curated shelves. Only Daily Pulse mounts eagerly; the rest lazy-mount near the fold. */}
      <View style={styles.shelves}>
        <RightNowPanel market={market} onPressItem={onPressItem} onPlan={() => navigation.navigate('Now')} onAround={() => navigation.navigate('Nearby')} />
        <ComingUp market={market} onPressEvent={onPressItem} onSeeAll={() => navigation.navigate('DailyPulse')} />
        <LazyShelf estHeight={260}><View style={{ paddingHorizontal: gutter }}><InlineDrop market={market} /></View></LazyShelf>

        {/* For you: guests and members, from what they really save, plan and open (lib/taste). */}
        <LazyShelf><TasteShelf market={market} coords={coords} onPressItem={onPressItem} /></LazyShelf>
        {nearShelf && (
          <LazyShelf>
            <Shelf title={t('discover.aroundYou')} subtitle={t('discover.shortWalk')} query={nearbyQuery} onPressItem={onPressItem} onSeeAll={() => navigation.navigate('Nearby')} />
          </LazyShelf>
        )}

        {/* Rating weighed by how many people gave it, so that is what the title says. */}
        <LazyShelf estHeight={320}><Shelf onSeeAll={all('loved')} title={t('home.loved')} subtitle={t('home.lovedB')} query={trendingQuery} variant="poster" onPressItem={onPressItem} /></LazyShelf>

        <LazyShelf><Shelf onSeeAll={all('outdoor')} title={t('home.outdoor')} query={outdoorQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf><Shelf onSeeAll={all('culture')} title={t('home.culture')} query={cultureQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf><Shelf onSeeAll={all('fun')} title={t('home.fun')} query={funQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf estHeight={300}><CityShelf market={market} onPick={(c) => navigation.navigate('Places', { list: `city-${c}` })} /></LazyShelf>
        <LazyShelf estHeight={300}><TripMakers market={market} onOpen={(o) => navigation.navigate('Organiser', { organiserId: o.id })} onSeeAll={() => navigation.navigate('Organisers', { group: 'trips' })} /></LazyShelf>

        <LazyShelf estHeight={160}><RadarTeaserCard onPress={() => navigation.navigate('Radar')} /></LazyShelf>

        <LazyShelf><Shelf onSeeAll={all('gems')} title={t('discover.hiddenGems')} subtitle={t('discover.underrated')} query={gemsQuery} onPressItem={onPressItem} /></LazyShelf>
        <LazyShelf><Shelf onSeeAll={all('season')} title={t(`discover.${season.key}`)} subtitle={t(`discover.${season.key}Sub`)} query={seasonalQuery} onPressItem={onPressItem} /></LazyShelf>

        <LazyShelf estHeight={320}>
          <View style={styles.block}>
            <AppText variant="title" accessibilityRole="header" style={[styles.blockTitle, { paddingHorizontal: gutter }]}>{t('home.byKind')}</AppText>
            <VibeCollections market={market} onPick={(category) => navigation.navigate('Places', { list: `kind-${category}` })} />
          </View>
        </LazyShelf>

          {/* People you may want to explore WITH — each card states why, when we know.
              Falls back to recently-active members when the graph has nothing to go on. */}
          <TravelersRow
            travelers={explorers}
            viewerId={userId}
            title={explorersAreReasoned ? t('discover.exploreWith') : t('home.people')}
            subtitle={explorersAreReasoned ? t('discover.shareSomething') : t('home.peopleB', { country: place.country })}
            onOpenProfile={(id) => navigation.navigate('PublicProfile', { userId: id })}
            onRequireAuth={() => navigation.navigate('SignIn')}
          />
        <LazyShelf estHeight={200}><OpenOutings navigation={navigation} market={market} userId={userId} hideJoined limit={6} style={{ paddingHorizontal: gutter }} /></LazyShelf>
        <LazyShelf estHeight={220}><BlueprintShelf navigation={navigation} /></LazyShelf>
        <LazyShelf estHeight={140}><MerchPromoCard market={market} onPress={() => navigation.navigate('Merch')} /></LazyShelf>
        <AppText variant="title" accessibilityRole="header" style={[styles.blockTitle, { paddingHorizontal: gutter }]}>{t('home.allPlaces', { city: place.city })}</AppText>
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
  masthead: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xxl, marginBottom: space.lg },
  mastSearch: { width: 420 },
  headlineDesk: { fontSize: 44, lineHeight: 54, letterSpacing: -1.2 },

  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, marginBottom: space.md, minHeight: 44 },
  topBarLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  locBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingEnd: 4, flexShrink: 1 },
  countryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, borderBottomWidth: 1, borderBottomColor: colors.line },
  countryFlag: { fontSize: 24 },
  countryLabel: { flex: 1 },
  bellBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 2, end: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },

  greet: { paddingHorizontal: space.base, marginBottom: space.base, gap: 2 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.base, marginBottom: space.base, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space.base, minHeight: 52 },

  // Two columns of plain rows on a phone, one ruled line of four on a desktop.
  actions: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.base, columnGap: space.base, marginBottom: space.lg },
  actionsDesk: { flexWrap: 'nowrap', columnGap: space.xl, marginBottom: space.xl },
  action: { flexGrow: 1, flexBasis: '45%', flexDirection: 'row', gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  actionDesk: { flexBasis: 0, borderTopWidth: 2, paddingVertical: space.base },
  actionOn: { borderTopColor: colors.accent },
  actionWords: { flex: 1, minWidth: 0 },

  chipScroll: { flexGrow: 0, marginBottom: space.xl },
  chipScrollContent: { paddingHorizontal: space.base, gap: space.sm, alignItems: 'center' },

  adminWrap: { marginBottom: space.md },
  adminToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginHorizontal: space.base, marginBottom: space.sm, minHeight: 36 },
  adminBar: { flexGrow: 0, height: 40 },
  adminBarContent: { paddingHorizontal: space.base, gap: space.sm, alignItems: 'center' },
  adminChip: { paddingVertical: 8, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line },

  shelves: { marginTop: space.xxl },
  block: { marginBottom: space.xxl },
  blockTitle: { marginBottom: space.sm },
});
