import React, { useEffect } from 'react'
import { CallHost } from './components/calls/CallHost'
import { useState } from 'react'
import { SayOnline } from './components/chat/SayOnline'
import { Easing, View, Platform, ActivityIndicator } from 'react-native'
import { useFonts } from 'expo-font'
import * as SplashScreen from 'expo-splash-screen'
import { dismissBootScreen } from './lib/boot'
import { startKeyboard } from './lib/web/keyboard'
import { GestureRoot } from './components/ui/GestureRoot'
import { NavigationContainer, DarkTheme, DefaultTheme, useNavigationContainerRef, StackActions, getPathFromState } from '@react-navigation/native'
import { fontAssets, colors, isDark, useReducedMotion, useLayout } from './lib/theme'
import { createStackNavigator } from '@react-navigation/stack'
import { dur, ease, travel } from './lib/motion'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { notePath } from './lib/auth/returnTo'
import './lib/auth/webOAuthReturn' // web: finish a Google redirect sign-in before navigation reads the URL
import { SessionProvider } from './providers/SessionProvider'
import { MarketProvider, useMarket } from './providers/MarketProvider'
import { LocationProvider } from './providers/LocationProvider'
import { LocaleProvider } from './providers/LocaleProvider'
import { DialogHost } from './components/ui/DialogHost'
import { FloatingTabBar } from './components/ui/FloatingTabBar'
import { DesktopRail } from './components/ui/DesktopRail'
import { DesktopFrame } from './components/ui/DesktopFrame'
import { usePushNotifications } from './lib/notifications/usePushNotifications'
import { useBirthdayReminders } from './lib/birthdays'
import { useSession } from './providers/SessionProvider'
import { useRadarAlerts } from './lib/radar/useRadarAlerts'
import BrowseShelvesScreen from './screens/BrowseShelvesScreen'
import ListingDetailScreen from './screens/ListingDetailScreen'
import { ConnectivityBar } from './components/offline/ConnectivityBar'
import { ScreenGuard } from './components/faults/ScreenGuard'
import { AppGuard } from './components/faults/AppGuard'
import { listenForFaults, onScreen } from './lib/faults/report'

// Screens load as their own chunks on the web. Admin-only tools: visitors never
// download code for screens only curators can open.
const lazyScreen = (load) => {
  const Lazy = React.lazy(load)
  return function LazyScreen(props) {
    return (
      <React.Suspense fallback={<View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgBase }}><ActivityIndicator accessibilityLabel="Loading" color={colors.accent} /></View>}>
        <Lazy {...props} />
      </React.Suspense>
    )
  }
}
// Everything except the first screen (Discover) and the place page (shared links) is
// also split, so a first visit downloads only what it shows.
const BrowseScreen = lazyScreen(() => import('./screens/BrowseScreen'))
const SavedScreen = lazyScreen(() => import('./screens/SavedScreen'))
const PlansScreen = lazyScreen(() => import('./screens/PlansScreen'))
const ProfileScreen = lazyScreen(() => import('./screens/ProfileScreen'))
const SettingsScreen = lazyScreen(() => import('./screens/SettingsScreen'))
const SignInScreen = lazyScreen(() => import('./screens/SignInScreen'))
const SearchScreen = lazyScreen(() => import('./screens/SearchScreen'))
const NearbyScreen = lazyScreen(() => import('./screens/NearbyScreen'))
const RadarScreen = lazyScreen(() => import('./screens/RadarScreen'))
const NotificationsScreen = lazyScreen(() => import('./screens/NotificationsScreen'))
const OrganizerHubScreen = lazyScreen(() => import('./screens/OrganizerHubScreen'))
const OrganizerProfileEditor = lazyScreen(() => import('./screens/OrganizerProfileEditor'))
const ListingAnalyticsScreen = lazyScreen(() => import('./screens/ListingAnalyticsScreen'))
const SafetyScreen = lazyScreen(() => import('./screens/SafetyScreen'))
const HiddenPeopleScreen = lazyScreen(() => import('./screens/HiddenPeopleScreen'))
const TagRequestsScreen = lazyScreen(() => import('./screens/TagRequestsScreen'))
const MessageRequestsScreen = lazyScreen(() => import('./screens/MessageRequestsScreen'))
const TripsScreen = lazyScreen(() => import('./screens/TripsScreen'))
const CalendarScreen = lazyScreen(() => import('./screens/CalendarScreen'))
const TripWorkspaceScreen = lazyScreen(() => import('./screens/TripWorkspaceScreen'))
const JoinScreen = lazyScreen(() => import('./screens/JoinScreen'))
const BlueprintPreviewScreen = lazyScreen(() => import('./screens/BlueprintPreviewScreen'))
const PhoneEntryScreen = lazyScreen(() => import('./screens/PhoneEntryScreen'))
const VerifyOtpScreen = lazyScreen(() => import('./screens/VerifyOtpScreen'))
const CreatePlanScreen = lazyScreen(() => import('./screens/CreatePlanScreen'))
const PlanDetailScreen = lazyScreen(() => import('./screens/PlanDetailScreen'))
const AddToPlanScreen = lazyScreen(() => import('./screens/AddToPlanScreen'))
const CollectionDetailScreen = lazyScreen(() => import('./screens/CollectionDetailScreen'))
const PublicProfileScreen = lazyScreen(() => import('./screens/PublicProfileScreen'))
const ActivityScreen = lazyScreen(() => import('./screens/ActivityScreen'))
const FollowListScreen = lazyScreen(() => import('./screens/FollowListScreen'))
const PublicCollectionScreen = lazyScreen(() => import('./screens/PublicCollectionScreen'))
const ArchitectScreen = lazyScreen(() => import('./screens/ArchitectScreen'))
const OutingResultScreen = lazyScreen(() => import('./screens/OutingResultScreen'))
const ComposeMomentScreen = lazyScreen(() => import('./screens/ComposeMomentScreen'))
const ComposeStoryScreen = lazyScreen(() => import('./screens/ComposeStoryScreen'))
const DmThreadScreen = lazyScreen(() => import('./screens/DmThreadScreen'))
const PlacesScreen = lazyScreen(() => import('./screens/PlacesScreen'))
const NotFoundScreen = lazyScreen(() => import('./screens/NotFoundScreen'))
const OrganisersScreen = lazyScreen(() => import('./screens/OrganisersScreen'))
const OrganiserScreen = lazyScreen(() => import('./screens/OrganiserScreen'))
const FindEventsScreen = lazyScreen(() => import('./screens/FindEventsScreen'))
const AgenciesScreen = lazyScreen(() => import('./screens/AgenciesScreen'))
const CallHistoryScreen = lazyScreen(() => import('./screens/CallHistoryScreen'))
const GroupThreadScreen = lazyScreen(() => import('./screens/GroupThreadScreen'))
const ConversationsScreen = lazyScreen(() => import('./screens/ConversationsScreen'))
const EnquiriesScreen = lazyScreen(() => import('./screens/EnquiriesScreen'))
const BlueprintsScreen = lazyScreen(() => import('./screens/BlueprintsScreen'))
const ExcursionsScreen = lazyScreen(() => import('./screens/ExcursionsScreen'))
const DailyPulseScreen = lazyScreen(() => import('./screens/DailyPulseScreen'))
const NowScreen = lazyScreen(() => import('./screens/NowScreen'))
const OfflineScreen = lazyScreen(() => import('./screens/OfflineScreen'))
const MerchScreen = lazyScreen(() => import('./screens/MerchScreen'))
const AboutScreen = lazyScreen(() => import('./screens/AboutScreen'))
const SupportScreen = lazyScreen(() => import('./screens/SupportScreen'))
const AdminIngestScreen = lazyScreen(() => import('./screens/AdminIngestScreen'))
const ParseListingTestScreen = lazyScreen(() => import('./screens/ParseListingTestScreen'))
const ReviewListingScreen = lazyScreen(() => import('./screens/ReviewListingScreen'))
const ImportPlacesScreen = lazyScreen(() => import('./screens/ImportPlacesScreen'))
const InboxScreen = lazyScreen(() => import('./screens/InboxScreen'))
const SeedVenuesScreen = lazyScreen(() => import('./screens/SeedVenuesScreen'))
const HarvestScreen = lazyScreen(() => import('./screens/HarvestScreen'))
const ManageScreen = lazyScreen(() => import('./screens/ManageScreen'))
const CreateDropScreen = lazyScreen(() => import('./screens/CreateDropScreen'))
const MerchManagerScreen = lazyScreen(() => import('./screens/MerchManagerScreen'))
const MerchOrdersScreen = lazyScreen(() => import('./screens/MerchOrdersScreen'))

const Stack = createStackNavigator()
const Tab = createBottomTabNavigator()

// Module scope on purpose: this has to run before the first render, or the
// native splash auto-hides and the fonts-still-loading gap shows through.
SplashScreen.preventAutoHideAsync()

// One QueryClient for the app. Discovery (and future data) get caching, request
// dedup, and stale-while-revalidate. Tuned for a discovery feed: results stay
// fresh a minute, no aggressive refetch-on-focus (venues don't change that fast).
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, gcTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false },
  },
})

// The tab bar is the app frame (Budget Planner will live here too). Detail,
// Review and the auth flow sit ABOVE it in the root stack, so they push over the
// whole frame — and Browse -> Detail -> Review still flows unchanged.
function MainTabs() {
  const reduced = useReducedMotion()
  const { isDesktop } = useLayout()
  return (
    <Tab.Navigator
      // Desktop navigates from the persistent rail (RootNavigator); the floating pod is
      // the phone pattern.
      tabBar={(props) => (isDesktop ? null : <FloatingTabBar {...props} />)}
      screenOptions={{
        headerShown: false,
        // Subtle cross-fade between tab scenes on native (off under reduce-motion).
        // Not on web: the fade leaves inactive tabs mounted at opacity 0 and still
        // keyboard-focusable; without it they're detached from the page.
        animation: reduced || Platform.OS === 'web' ? 'none' : 'fade',
      }}
      screenLayout={({ route, navigation, children }) => <ScreenGuard name={route.name} onHome={route.name === 'BrowseTab' ? null : () => navigation.navigate('BrowseTab')}>{children}</ScreenGuard>}
    >
      <Tab.Screen name="BrowseTab" component={BrowseShelvesScreen} options={{ title: 'Discover' }} />
      <Tab.Screen name="FeedTab" component={BrowseScreen} options={{ title: 'Feed' }} />
      <Tab.Screen name="TripsTab" component={TripsScreen} options={{ title: 'Outings' }} />
      <Tab.Screen name="SavedTab" component={SavedScreen} options={{ title: 'Saved' }} />
      <Tab.Screen name="ProfileTab" component={ProfileScreen} options={{ title: 'You' }} />
    </Tab.Navigator>
  )
}

// First-run gate: until a market has been chosen (guest storage or profile), the
// getting-started country card stands in for the whole app. Once chosen,
// needsOnboarding flips false and the normal navigator mounts at Explore. Kept
// inside MarketProvider/LocaleProvider so it has market + i18n context.
// Deliberate, minimal screen motion (spec): a soft fade + gentle 14px rise on
// push, with a dark overlay behind the incoming card. Restraint reads as premium.
// Screens arrive with the motion tokens: decelerating in, quicker out (lib/motion.js).
const openSpec = { animation: 'timing', config: { duration: dur.enter, easing: ease.enter } }
const closeSpec = { animation: 'timing', config: { duration: dur.exit, easing: ease.exit } }
function cinematicInterpolator({ current }) {
  return {
    cardStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
      transform: [{ translateY: current.progress.interpolate({ inputRange: [0, 1], outputRange: [travel.panel / 2, 0] }) }],
    },
    overlayStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }),
    },
  }
}

// Dark navigation theme so screen backgrounds/transitions never flash white.
const navTheme = {
  ...(isDark ? DarkTheme : DefaultTheme),
  colors: {
    ...(isDark ? DarkTheme : DefaultTheme).colors,
    background: colors.bgBase,
    card: colors.bgBase,
    text: colors.textHi,
    border: colors.line,
    primary: colors.accent,
  },
}

// Inbound deep links. The custom scheme (fourty4://c/<slug>, fourty4://u/<id>) works
// as soon as the app is installed; the https prefix is future-proofing for when a web
// host serves apple-app-site-association / assetlinks.json (universal links). Shared
// collections resolve by slug; a profile link opens the public profile.
// Addresses carry only plain values. Screens are often opened with a whole object in their
// params (a place card passes `item`); left alone, the address became
// /p/undefined/undefined?item=[object Object], so a refresh or a shared link failed. Place
// routes take kind and id from the item; any object-valued param stays in memory only.
function addressParams(name, params) {
  if (!params) return params;
  // An outing's address is only the outing: not your role in it, nor which tab was open.
  if (name === 'TripWorkspace') return { tripId: params.tripId };
  // Likewise a conversation: no names or drafted words in an address.
  if (name === 'DmThread') return { otherUserId: params.otherUserId };
  if (name === 'GroupThread') return { groupId: params.groupId };
  if (name === 'FollowList') return { userId: params.userId, mode: params.mode };
  const out = {};
  const item = params.item && typeof params.item === 'object' ? params.item : null;
  if (name === 'ListingDetail' && item && params.id == null && item.id) {
    out.kind = item.kind === 'event' ? 'event' : 'venue';
    out.id = item.id;
  }
  for (const [k, v] of Object.entries(params)) {
    if (v == null || typeof v === 'object' || typeof v === 'function') continue;
    out[k] = v;
  }
  return out;
}
function addressState(state) {
  if (!state?.routes) return state;
  return { ...state, routes: state.routes.map((r) => ({ ...r, params: addressParams(r.name, r.params), state: r.state ? addressState(r.state) : r.state })) };
}

const linking = {
  prefixes: ['fourty4://', 'https://purday.app'],
  getPathFromState: (state, options) => getPathFromState(addressState(state), options),
  // Clean web addresses, so a refresh, a bookmark, the installed PWA and the sign-in
  // return all land on the same page. Screens not listed keep working; they just
  // don't get an address of their own.
  config: {
    screens: {
      Main: {
        path: '',
        screens: {
          BrowseTab: '',
          FeedTab: 'feed',
          TripsTab: 'outings',
          SavedTab: 'saved',
          ProfileTab: 'you',
        },
      },
      PublicCollection: 'c/:slug',
      PublicProfile: 'u/:userId',
      ListingDetail: 'p/:kind/:id',
      TripWorkspace: 'outings/:tripId',
      Join: 'join/:token',
      BlueprintPreview: 'blueprints/:tripId',
      Blueprints: 'blueprints',
      Architect: 'plan',
      OutingResult: 'outing',
      Radar: 'radar',
      Search: 'search',
      Nearby: 'nearby',
      // /tonight is the address already shared; it keeps working
      DailyPulse: { path: 'events', alias: ['tonight'] },
      Excursions: 'excursions',
      Organisers: 'organisers',
      Places: 'places/:list',
      Organiser: 'organisers/:organiserId',
      FindEvents: 'admin/find-events', Agencies: 'admin/agencies',
      Now: 'now',
      Offline: 'offline',
      ComposeMoment: 'share',
      Notifications: 'notifications',
      Conversations: 'messages',
      MessageRequests: 'messages/requests',
      DmThread: 'messages/with/:otherUserId',
      GroupThread: 'messages/group/:groupId',
      TagRequests: 'tag-requests',
      Activity: 'activity',
      FollowList: 'u/:userId/:mode',
      ComposeStory: 'story/new',
      Enquiries: 'enquiries',
      CallHistory: 'calls',
      Calendar: 'calendar',
      Settings: 'settings',
      HiddenPeople: 'settings/hidden',
      Safety: 'safety',
      Merch: 'store',
      About: 'about',
      Support: 'help',
      SignIn: 'sign-in',
      // The rest had automatic addresses (/ScreenName); those keep working.
      AddToPlan: { path: 'plans/add', alias: ['AddToPlan'] },
      AdminIngest: { path: 'admin/add', alias: ['AdminIngest'] },
      CollectionDetail: { path: 'collection', alias: ['CollectionDetail'] },
      CreateDrop: { path: 'admin/drop', alias: ['CreateDrop'] },
      CreatePlan: { path: 'plans/new', alias: ['CreatePlan'] },
      Harvest: { path: 'admin/harvest', alias: ['Harvest'] },
      ImportPlaces: { path: 'admin/import', alias: ['ImportPlaces'] },
      Inbox: { path: 'admin/inbox', alias: ['Inbox'] },
      ListingAnalytics: { path: 'organiser-tools/figures', alias: ['ListingAnalytics'] },
      Manage: { path: 'admin/manage', alias: ['Manage'] },
      MerchManager: { path: 'admin/store', alias: ['MerchManager'] },
      MerchOrders: { path: 'admin/orders', alias: ['MerchOrders'] },
      OrganizerHub: { path: 'organiser-tools', alias: ['OrganizerHub'] },
      OrganizerProfileEditor: { path: 'organiser-tools/profile', alias: ['OrganizerProfileEditor'] },
      ParseListingTest: { path: 'admin/read-caption', alias: ['ParseListingTest'] },
      PhoneEntry: { path: 'sign-in/phone', alias: ['PhoneEntry'] },
      PlanDetail: { path: 'plans/one', alias: ['PlanDetail'] },
      Plans: { path: 'plans', alias: ['Plans'] },
      ReviewListing: { path: 'admin/listing', alias: ['ReviewListing'] },
      SeedVenues: { path: 'admin/seed', alias: ['SeedVenues'] },
      VerifyOtp: { path: 'sign-in/code', alias: ['VerifyOtp'] },
      Feed: { path: 'feed-old', alias: ['Feed'] },
      NotFound: '*',
    },
  },
}

// Browser tab / history / bookmark titles. A screen can override with
// navigation.setOptions({ title }) (place pages use the place's name).
const PAGE_TITLES = {
  BrowseTab: 'Discover', FeedTab: 'Feed', TripsTab: 'Outings', SavedTab: 'Saved', ProfileTab: 'You',
  Architect: 'Plan an outing', DailyPulse: 'Events', Excursions: 'Organised outings', Now: 'Right now', Places: 'Places', NotFound: 'Page not found', Offline: 'Available offline', Merch: 'Store', SignIn: 'Sign in',
  Support: 'Help & support', Conversations: 'Messages', MessageRequests: 'Message requests', TagRequests: 'Tag requests', Activity: 'Activity', Enquiries: 'Your enquiries', DmThread: 'Messages', GroupThread: 'Group', CallHistory: 'Calls', Organisers: 'Organisers', Organiser: 'Organiser', FindEvents: 'Find events', HiddenPeople: 'Hidden people',
  TripWorkspace: 'Outing', Join: 'Invitation', BlueprintPreview: 'Plan to copy', ListingDetail: 'Place', PublicProfile: 'Profile',
  PublicCollection: 'Collection', CollectionDetail: 'Collection', OutingResult: 'Your outing',
  ComposeMoment: 'Share a moment', ComposeStory: 'New story', FollowList: 'People',
}
const documentTitle = {
  formatter: (options, route) => {
    const page = options?.title || PAGE_TITLES[route?.name] || route?.name
    return page && page !== 'Discover' ? `${page} · Purday` : 'Purday'
  },
}

// The focused leaf route ("BrowseTab", "Radar", …) for the desktop rail's highlight.
function leafRoute(state) {
  let s = state
  while (s?.routes?.[s.index ?? 0]?.state) s = s.routes[s.index ?? 0].state
  return s?.routes?.[s.index ?? 0]?.name ?? null
}

// Keyboard users must always see where focus is. React Native Web leaves focus rings to
// the browser, and several of our custom surfaces suppress them, so one global rule
// restores a visible ring for keyboard focus only (not mouse clicks).
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('purday-a11y')) {
  const el = document.createElement('style')
  el.id = 'purday-a11y'
  el.textContent = [
    `:focus-visible { outline: 2px solid ${colors.accent2} !important; outline-offset: 2px; border-radius: 4px; }`,
    // a field inside a box that draws its own focus ring
    '[data-bare]:focus-visible { outline: none !important; }',
    '@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }',
  ].join('\n')
  document.head.appendChild(el)
}

// Web: screens that navigation hides (an inactive tab, the screen under the one on top)
// get aria-hidden but stay in the DOM, so a keyboard user could Tab into invisible
// content. Mirror aria-hidden onto `inert`, which removes it from focus and pointer
// interaction too. Decorative aria-hidden elements aren't interactive anyway.
function useInertHiddenScreens() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return undefined;
    const sync = (el) => {
      const hide = el.getAttribute('aria-hidden') === 'true' && el.querySelector('[tabindex],a,button,input,textarea,select');
      if (hide && !el.inert) el.inert = true;
      else if (!hide && el.inert && el.dataset.purdayInert !== 'keep') el.inert = false;
    };
    document.querySelectorAll('[aria-hidden]').forEach(sync);
    const mo = new MutationObserver((records) => {
      for (const r of records) if (r.target.nodeType === 1) sync(r.target);
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['aria-hidden'], subtree: true });
    return () => mo.disconnect();
  }, []);
}

function RootNavigator() {
  useInertHiddenScreens()
  const { isDesktop, railW } = useLayout()
  const [current, setCurrent] = useState('BrowseTab')
  // Every page shown is remembered as the place to return to after signing in.
  const arrived = (st) => { setCurrent(leafRoute(st)); onScreen(leafRoute(st)); if (st) notePath(linking.getPathFromState(st, linking.config)) }
  const reduced = useReducedMotion()
  const navigationRef = useNavigationContainerRef()
  // Register the device push token on sign-in and route notification taps.
  usePushNotifications(navigationRef)
  // Today's friend birthdays become notifications, once per friend per year (no-op until the migration exists).
  useBirthdayReminders(useSession().session?.user?.id ?? null)
  // Radar alerts: foreground proximity checks for signed-in users who opted in on this device.
  useRadarAlerts()
  // Reduce-motion: no card animation at all. Otherwise the cinematic fade+rise.
  const motionOptions = reduced
    ? { animationEnabled: false }
    : {
        gestureEnabled: true,
        cardOverlayEnabled: true,
        transitionSpec: { open: openSpec, close: closeSpec },
        cardStyleInterpolator: cinematicInterpolator,
      }
  return (
    <NavigationContainer
      theme={navTheme}
      ref={navigationRef}
      linking={linking}
      documentTitle={documentTitle}
      // A page opened straight from a link/refresh has no history, so its Back button
      // would do nothing (and phone stack screens have no tab bar): go to Discover.
      onUnhandledAction={(action) => {
        if (action?.type === 'GO_BACK' || action?.type === 'POP') {
          navigationRef.reset({ index: 0, routes: [{ name: 'Main' }] })
        }
      }}
      onReady={() => arrived(navigationRef.getRootState())}
      onStateChange={arrived}
    >
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgBase }}>
      {isDesktop ? (
        <DesktopRail
          width={railW}
          current={current}
          onNavigate={(e) => {
            // A rail entry switches section: unwind to the frame, then go there, so
            // Back never walks through a trail of unrelated sections.
            if (navigationRef.canGoBack()) navigationRef.dispatch(StackActions.popToTop())
            if (e.tab) navigationRef.navigate('Main', { screen: e.key })
            else navigationRef.navigate(e.key)
          }}
        />
      ) : null}
      <View style={{ flex: 1 }}>
      <ConnectivityBar current={current} onOpen={() => navigationRef.navigate('Offline')} />
      <Stack.Navigator
        initialRouteName="Main"
        // headerMode 'float' (web): with the default ('screen'), a stack card that fills the whole
        // body - every phone-width screen, where there is no desktop rail - switches to React
        // Navigation's "page" mode (min-height: 100%, no overflow) and expects document.body
        // to scroll. Our body is overflow: hidden (public/index.html), so place pages, outings
        // and every other pushed screen could not scroll at all on phones. 'float' keeps the
        // card bounded so each screen's own ScrollView scrolls. Headers are hidden, so nothing
        // else changes.
        screenOptions={{ headerShown: false, ...(Platform.OS === 'web' ? { headerMode: 'float' } : null), ...motionOptions }}
        screenLayout={({ route, navigation, children }) => <DesktopFrame routeName={route.name}><ScreenGuard name={route.name} onHome={route.name === 'Main' ? null : () => navigation.reset({ index: 0, routes: [{ name: 'Main' }] })}>{children}</ScreenGuard></DesktopFrame>}
      >
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen name="Feed" component={BrowseScreen} />
        <Stack.Screen name="ComposeMoment" component={ComposeMomentScreen} />
        <Stack.Screen name="ComposeStory" component={ComposeStoryScreen} />
        <Stack.Screen name="DmThread" component={DmThreadScreen} />
        <Stack.Screen name="Excursions" component={ExcursionsScreen} />
        <Stack.Screen name="Places" component={PlacesScreen} />
        <Stack.Screen name="Organisers" component={OrganisersScreen} />
        <Stack.Screen name="Organiser" component={OrganiserScreen} />
        <Stack.Screen name="FindEvents" component={FindEventsScreen} />
        <Stack.Screen name="Agencies" component={AgenciesScreen} />
        <Stack.Screen name="CallHistory" component={CallHistoryScreen} />
        <Stack.Screen name="GroupThread" component={GroupThreadScreen} />
        <Stack.Screen name="Conversations" component={ConversationsScreen} />
        <Stack.Screen name="Enquiries" component={EnquiriesScreen} />
        <Stack.Screen name="Blueprints" component={BlueprintsScreen} />
        <Stack.Screen name="SignIn" component={SignInScreen} />
        <Stack.Screen name="Search" component={SearchScreen} />
        <Stack.Screen name="Nearby" component={NearbyScreen} />
        <Stack.Screen name="Radar" component={RadarScreen} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        <Stack.Screen name="OrganizerHub" component={OrganizerHubScreen} />
        <Stack.Screen name="OrganizerProfileEditor" component={OrganizerProfileEditor} />
        <Stack.Screen name="ListingAnalytics" component={ListingAnalyticsScreen} />
        <Stack.Screen name="Safety" component={SafetyScreen} />
        <Stack.Screen name="HiddenPeople" component={HiddenPeopleScreen} />
        <Stack.Screen name="TagRequests" component={TagRequestsScreen} />
        <Stack.Screen name="MessageRequests" component={MessageRequestsScreen} />
        <Stack.Screen name="Calendar" component={CalendarScreen} />
        <Stack.Screen name="TripWorkspace" component={TripWorkspaceScreen} />
        <Stack.Screen name="Join" component={JoinScreen} />
        <Stack.Screen name="BlueprintPreview" component={BlueprintPreviewScreen} />
        <Stack.Screen name="AdminIngest" component={AdminIngestScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="ListingDetail" component={ListingDetailScreen} />
        <Stack.Screen name="PhoneEntry" component={PhoneEntryScreen} />
        <Stack.Screen name="VerifyOtp" component={VerifyOtpScreen} />
        <Stack.Screen name="ParseListingTest" component={ParseListingTestScreen} />
        <Stack.Screen name="ReviewListing" component={ReviewListingScreen} />
        <Stack.Screen name="Plans" component={PlansScreen} />
        <Stack.Screen name="CreatePlan" component={CreatePlanScreen} />
        <Stack.Screen name="PlanDetail" component={PlanDetailScreen} />
        <Stack.Screen name="AddToPlan" component={AddToPlanScreen} />
        <Stack.Screen name="ImportPlaces" component={ImportPlacesScreen} />
        <Stack.Screen name="Inbox" component={InboxScreen} />
        <Stack.Screen name="SeedVenues" component={SeedVenuesScreen} />
        <Stack.Screen name="Harvest" component={HarvestScreen} />
        <Stack.Screen name="Manage" component={ManageScreen} />
        <Stack.Screen name="CollectionDetail" component={CollectionDetailScreen} />
        <Stack.Screen name="PublicProfile" component={PublicProfileScreen} />
        <Stack.Screen name="Activity" component={ActivityScreen} />
        <Stack.Screen name="FollowList" component={FollowListScreen} />
        <Stack.Screen name="PublicCollection" component={PublicCollectionScreen} />
        <Stack.Screen name="Architect" component={ArchitectScreen} />
        <Stack.Screen name="OutingResult" component={OutingResultScreen} />
        <Stack.Screen name="DailyPulse" component={DailyPulseScreen} />
        <Stack.Screen name="Now" component={NowScreen} />
        <Stack.Screen name="Offline" component={OfflineScreen} />
        <Stack.Screen name="CreateDrop" component={CreateDropScreen} />
        <Stack.Screen name="Merch" component={MerchScreen} />
        <Stack.Screen name="MerchManager" component={MerchManagerScreen} />
        <Stack.Screen name="MerchOrders" component={MerchOrdersScreen} />
        <Stack.Screen name="About" component={AboutScreen} />
        <Stack.Screen name="Support" component={SupportScreen} />
        <Stack.Screen name="NotFound" component={NotFoundScreen} />
      </Stack.Navigator>
      </View>
      </View>
    </NavigationContainer>
  )
}

// Native: hold on the bundled typefaces (the splash covers the wait).
// Web: the faces are declared and preloaded by public/index.html, so they download in
// parallel with this bundle. Wait for the ones the first screen uses, but never more
// than a short cap: on a very slow link the app shows in the system face and swaps
// when the font lands, instead of staying blank.
const WEB_FONT_CAP_MS = 1200
function useWebFontsReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let done = false
    const finish = () => { if (!done) { done = true; setReady(true) } }
    let ar = false
    try { ar = window.localStorage.getItem('app.language') === 'ar' } catch {}
    const faces = ['16px IBMPlexSans_400Regular', '16px IBMPlexSans_500Medium', '16px IBMPlexSans_600SemiBold', '16px Alexandria_700Bold',
      ...(ar ? ['16px IBMPlexSansArabic_400Regular', '16px IBMPlexSansArabic_600SemiBold'] : [])]
    const timer = setTimeout(finish, WEB_FONT_CAP_MS)
    if (typeof document !== 'undefined' && document.fonts?.load) Promise.all(faces.map((f) => document.fonts.load(f))).then(finish, finish)
    else finish()
    return () => clearTimeout(timer)
  }, [])
  return ready
}
const useNativeFonts = () => useFonts(fontAssets())[0]
const useAppFonts = Platform.OS === 'web' ? useWebFontsReady : useNativeFonts

startKeyboard()
listenForFaults()

export default function App() {
  const fontsLoaded = useAppFonts()

  // The native splash covers the wait, so there is no spinner and no flash of a
  // bare background between launch and first paint — it shares bgBase with the
  // app shell below, so the handoff is just the mark disappearing.
  useEffect(() => {
    if (!fontsLoaded) return
    SplashScreen.hideAsync(); dismissBootScreen()
    // Web: warm the chunks a visitor is likely to open next, so the tab bar and search feel
    // instant — but only once the first screen's own data has arrived (measured: warming at
    // first paint put six chunk downloads in the same window as Discover's first queries).
    // Capped at 10 s so a slow or stuck query never stops the warm-up entirely.
    if (Platform.OS === 'web') {
      let cancelled = false
      const warm = () => { if (cancelled) return; cancelled = true; for (const load of [
        () => import('./screens/SearchScreen'), () => import('./screens/RadarScreen'), () => import('./screens/TripsScreen'),
        () => import('./screens/SavedScreen'), () => import('./screens/ProfileScreen'), () => import('./screens/BrowseScreen'),
      ]) load().catch(() => {}) }
      const started = Date.now()
      const iv = setInterval(() => {
        const settled = queryClient.isFetching() === 0 && Date.now() - started > 1500
        if (settled || Date.now() - started > 10000) { clearInterval(iv); const ric = window.requestIdleCallback; ric ? ric(warm, { timeout: 2000 }) : warm() }
      }, 400)
      return () => { cancelled = true; clearInterval(iv) }
    }
  }, [fontsLoaded])

  if (!fontsLoaded) return null
  return (
    <AppGuard>
    <GestureRoot style={{ flex: 1, backgroundColor: colors.bgBase }}>
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <LocaleProvider>
        <SessionProvider>
          <MarketProvider>
            <LocationProvider>
              <CallHost>
                <SayOnline />
                <RootNavigator />
                <DialogHost />
              </CallHost>
            </LocationProvider>
          </MarketProvider>
        </SessionProvider>
        </LocaleProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
    </GestureRoot>
    </AppGuard>
  )
}
