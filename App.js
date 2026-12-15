import React, { useEffect } from 'react'
import { useState } from 'react'
import { Easing, View, Platform, ActivityIndicator } from 'react-native'
import { useFonts } from 'expo-font'
import * as SplashScreen from 'expo-splash-screen'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { NavigationContainer, DarkTheme, useNavigationContainerRef, StackActions } from '@react-navigation/native'
import { fontAssets, colors, useReducedMotion, useLayout } from './lib/theme'
import { createStackNavigator } from '@react-navigation/stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './lib/auth/webOAuthReturn' // web: finish a Google redirect sign-in before navigation reads the URL
import { SessionProvider } from './providers/SessionProvider'
import { MarketProvider, useMarket } from './providers/MarketProvider'
import { LocationProvider } from './providers/LocationProvider'
import { LocaleProvider } from './providers/LocaleProvider'
import OnboardingScreen from './screens/OnboardingScreen'
import { FloatingTabBar } from './components/ui/FloatingTabBar'
import { DesktopRail } from './components/ui/DesktopRail'
import { DesktopFrame } from './components/ui/DesktopFrame'
import { usePushNotifications } from './lib/notifications/usePushNotifications'
import { useRadarAlerts } from './lib/radar/useRadarAlerts'
import BrowseScreen from './screens/BrowseScreen'
import BrowseShelvesScreen from './screens/BrowseShelvesScreen'
import SavedScreen from './screens/SavedScreen'
import PlansScreen from './screens/PlansScreen'
import ProfileScreen from './screens/ProfileScreen'
import SettingsScreen from './screens/SettingsScreen'
import ListingDetailScreen from './screens/ListingDetailScreen'
import SignInScreen from './screens/SignInScreen'
import SearchScreen from './screens/SearchScreen'
import NearbyScreen from './screens/NearbyScreen'
import RadarScreen from './screens/RadarScreen'
import NotificationsScreen from './screens/NotificationsScreen'
import OrganizerHubScreen from './screens/OrganizerHubScreen'
import OrganizerProfileEditor from './screens/OrganizerProfileEditor'
import ListingAnalyticsScreen from './screens/ListingAnalyticsScreen'
import SafetyScreen from './screens/SafetyScreen'
import HiddenPeopleScreen from './screens/HiddenPeopleScreen'
import TagRequestsScreen from './screens/TagRequestsScreen'
import MessageRequestsScreen from './screens/MessageRequestsScreen'
import TripsScreen from './screens/TripsScreen'
import CalendarScreen from './screens/CalendarScreen'
import TripWorkspaceScreen from './screens/TripWorkspaceScreen'
import BlueprintPreviewScreen from './screens/BlueprintPreviewScreen'
import PhoneEntryScreen from './screens/PhoneEntryScreen'
import VerifyOtpScreen from './screens/VerifyOtpScreen'
import CreatePlanScreen from './screens/CreatePlanScreen'
import PlanDetailScreen from './screens/PlanDetailScreen'
import AddToPlanScreen from './screens/AddToPlanScreen'
import CollectionDetailScreen from './screens/CollectionDetailScreen'
import PublicProfileScreen from './screens/PublicProfileScreen'
import ActivityScreen from './screens/ActivityScreen'
import FollowListScreen from './screens/FollowListScreen'
import PublicCollectionScreen from './screens/PublicCollectionScreen'
import ArchitectScreen from './screens/ArchitectScreen'
import OutingResultScreen from './screens/OutingResultScreen'
import ComposeMomentScreen from './screens/ComposeMomentScreen'
import ComposeStoryScreen from './screens/ComposeStoryScreen'
import DmThreadScreen from './screens/DmThreadScreen'
import ConversationsScreen from './screens/ConversationsScreen'
import BlueprintsScreen from './screens/BlueprintsScreen'
import DailyPulseScreen from './screens/DailyPulseScreen'
import MerchScreen from './screens/MerchScreen'
import AboutScreen from './screens/AboutScreen'
import SupportScreen from './screens/SupportScreen'

// Admin-only tools are split into their own chunks on the web: visitors never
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
const openSpec = { animation: 'timing', config: { duration: 240, easing: Easing.out(Easing.cubic) } }
const closeSpec = { animation: 'timing', config: { duration: 190, easing: Easing.in(Easing.cubic) } }
function cinematicInterpolator({ current }) {
  return {
    cardStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
      transform: [{ translateY: current.progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
    },
    overlayStyle: {
      opacity: current.progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }),
    },
  }
}

// Dark navigation theme so screen backgrounds/transitions never flash white.
const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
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
const linking = {
  prefixes: ['fourty4://', 'https://4forty4.app'],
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
      BlueprintPreview: 'blueprints/:tripId',
      Blueprints: 'blueprints',
      Architect: 'plan',
      Radar: 'radar',
      Search: 'search',
      Nearby: 'nearby',
      DailyPulse: 'tonight',
      Notifications: 'notifications',
      Conversations: 'messages',
      Calendar: 'calendar',
      Settings: 'settings',
      HiddenPeople: 'settings/hidden',
      Safety: 'safety',
      Merch: 'store',
      About: 'about',
      Support: 'help',
      SignIn: 'sign-in',
    },
  },
}

// Browser tab / history / bookmark titles. A screen can override with
// navigation.setOptions({ title }) (place pages use the place's name).
const PAGE_TITLES = {
  BrowseTab: 'Discover', FeedTab: 'Feed', TripsTab: 'Outings', SavedTab: 'Saved', ProfileTab: 'You',
  Architect: 'Plan an outing', DailyPulse: 'Tonight', Merch: 'Store', SignIn: 'Sign in',
  Support: 'Help & support', Conversations: 'Messages', DmThread: 'Messages', HiddenPeople: 'Hidden people',
  TripWorkspace: 'Outing', BlueprintPreview: 'Blueprint', ListingDetail: 'Place', PublicProfile: 'Profile',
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
    `:focus-visible { outline: 2px solid ${colors.accent2} !important; outline-offset: 2px; border-radius: 6px; }`,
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
  const { needsOnboarding } = useMarket()
  const { isDesktop, railW } = useLayout()
  const [current, setCurrent] = useState('BrowseTab')
  const reduced = useReducedMotion()
  const navigationRef = useNavigationContainerRef()
  // Register the device push token on sign-in and route notification taps.
  usePushNotifications(navigationRef)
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
  if (needsOnboarding) return <OnboardingScreen />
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
      onReady={() => setCurrent(leafRoute(navigationRef.getRootState()))}
      onStateChange={(st) => setCurrent(leafRoute(st))}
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
      <Stack.Navigator
        initialRouteName="Main"
        screenOptions={{ headerShown: false, ...motionOptions }}
        screenLayout={({ route, children }) => <DesktopFrame routeName={route.name}>{children}</DesktopFrame>}
      >
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen name="Feed" component={BrowseScreen} />
        <Stack.Screen name="ComposeMoment" component={ComposeMomentScreen} />
        <Stack.Screen name="ComposeStory" component={ComposeStoryScreen} />
        <Stack.Screen name="DmThread" component={DmThreadScreen} />
        <Stack.Screen name="Conversations" component={ConversationsScreen} />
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
        <Stack.Screen name="CreateDrop" component={CreateDropScreen} />
        <Stack.Screen name="Merch" component={MerchScreen} />
        <Stack.Screen name="MerchManager" component={MerchManagerScreen} />
        <Stack.Screen name="MerchOrders" component={MerchOrdersScreen} />
        <Stack.Screen name="About" component={AboutScreen} />
        <Stack.Screen name="Support" component={SupportScreen} />
      </Stack.Navigator>
      </View>
      </View>
    </NavigationContainer>
  )
}

export default function App() {
  // Hold on the loaded typefaces so no screen renders in a fallback face first.
  const [fontsLoaded] = useFonts(fontAssets())

  // The native splash covers the wait, so there is no spinner and no flash of a
  // bare background between launch and first paint — it shares bgBase with the
  // app shell below, so the handoff is just the mark disappearing.
  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync()
  }, [fontsLoaded])

  if (!fontsLoaded) return null
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bgBase }}>
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <LocaleProvider>
        <SessionProvider>
          <MarketProvider>
            <LocationProvider>
              <RootNavigator />
            </LocationProvider>
          </MarketProvider>
        </SessionProvider>
        </LocaleProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
