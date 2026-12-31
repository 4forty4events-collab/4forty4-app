// App-wide render smoke test: every file in screens/ renders from its REAL source with
// data hooks in their first-load state (no data yet) and no route params, the state every
// user passes through. Child components and native modules are stubbed, so this checks
// each screen's own body — hooks order, memos, derived values, render helpers — not its
// children. It exists because a use-before-declare crash white-screened the outing screen
// while every logic test passed; this net covers the same class of bug on every screen.
//
// Screens that legitimately require navigation params (they are only ever opened with
// them) get the minimal params from PARAMS below — not data, just ids.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const WIN = { w: 390, h: 844, signedIn: false };
const OUT = process.argv[2];
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const babel = require('@babel/core');
const React = require('react');
const { renderToString } = require('react-dom/server');

const compile = (src) => {
  const { code } = babel.transformFileSync(src, {
    babelrc: false, configFile: false,
    plugins: [
      // Automatic runtime, as Metro uses — screens don't all import React.
      [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'automatic' }],
      require.resolve('@babel/plugin-transform-modules-commonjs'),
    ],
  });
  const dest = path.join(OUT, src);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, code);
  return dest;
};

// ---- stubs (same approach as workspace.smoke.test.mjs) --------------------------------
const host = (name) => {
  const C = (props) => React.createElement('div', { 'data-c': name }, props?.children ?? null);
  C.displayName = name;
  return C;
};
const FlatList = ({ data = [], renderItem, keyExtractor, ListEmptyComponent, ListHeaderComponent, ListFooterComponent }) => {
  const node = (c) => (c == null ? null : typeof c === 'function' ? React.createElement(c) : c);
  return React.createElement('div', null,
    node(ListHeaderComponent),
    (data ?? []).length
      ? data.map((item, index) => React.createElement(React.Fragment, { key: keyExtractor ? keyExtractor(item, index) : index }, renderItem({ item, index })))
      : node(ListEmptyComponent),
    node(ListFooterComponent));
};
const SectionList = ({ sections = [], renderItem, renderSectionHeader, ListEmptyComponent }) => React.createElement('div', null,
  sections.length ? sections.map((sec, si) => React.createElement(React.Fragment, { key: si },
    renderSectionHeader ? renderSectionHeader({ section: sec }) : null,
    (sec.data ?? []).map((item, index) => React.createElement(React.Fragment, { key: index }, renderItem({ item, index, section: sec })))))
    : (typeof ListEmptyComponent === 'function' ? React.createElement(ListEmptyComponent) : ListEmptyComponent ?? null));
const Modal = ({ visible, children }) => (visible ? React.createElement('div', null, children) : null);

const num = new Proxy({}, { get: (_t, k) => (typeof k === 'string' ? 8 : undefined) });
// A "deep" stub for anything that isn't a component or hook: every property, call and
// iteration yields another stub, so a screen's own logic runs without the stub itself
// throwing. Numbers coerce to 0, strings to ''.
function deep(label = 'stub') {
  const fn = function stub() { return deep(`${label}()`); };
  return new Proxy(fn, {
    get: (t, k) => {
      if (k === Symbol.toPrimitive) return (hint) => (hint === 'number' ? 0 : '');
      if (k === Symbol.iterator) return function* empty() {};
      if (k === 'then') return undefined; // not a thenable
      if (k === 'toString' || k === 'valueOf') return () => '';
      if (k === '$$typeof') return undefined;
      if (k === 'length') return 0;
      if (typeof k === 'symbol') return undefined;
      return deep(`${label}.${k}`);
    },
    apply: () => deep(`${label}()`),
    construct: () => deep(`new ${label}`),
  });
}
const colorProxy = new Proxy({}, { get: () => '#888888' });
const animatedValue = () => {
  const v = { setValue() {}, interpolate: () => v, addListener: () => 'id', removeListener() {}, removeAllListeners() {}, stopAnimation() {}, setOffset() {}, flattenOffset() {}, x: null, y: null };
  v.x = v; v.y = v;
  return v;
};
const anim = () => ({ start: (cb) => cb?.({ finished: true }), stop() {}, reset() {} });
const Animated = new Proxy({
  Value: function Value() { return animatedValue(); },
  ValueXY: function ValueXY() { return animatedValue(); },
  timing: anim, spring: anim, decay: anim, sequence: anim, parallel: anim, stagger: anim, loop: anim, delay: anim,
  event: () => () => {}, add: animatedValue, multiply: animatedValue, diffClamp: animatedValue, modulo: animatedValue,
  createAnimatedComponent: (C) => (typeof C === 'string' ? host(C) : C),
  FlatList, ScrollView: host('Animated.ScrollView'),
}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^[A-Z]/.test(k) ? host(`Animated.${k}`) : undefined)) });

const RN = {
  StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {}, flatten: (s) => s, compose: (a, b) => [a, b] },
  Platform: { OS: 'ios', select: (o) => o.ios ?? o.default, Version: 17 },
  Alert: { alert: () => {} },
  Share: { share: async () => ({}) },
  Linking: { openURL: async () => {}, canOpenURL: async () => true, addEventListener: () => ({ remove() {} }), getInitialURL: async () => null },
  Keyboard: { dismiss() {}, addListener: () => ({ remove() {} }) },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  Dimensions: { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), addEventListener: () => ({ remove() {} }) },
  PixelRatio: { get: () => 3, roundToNearestPixel: (n) => n },
  I18nManager: { isRTL: false, forceRTL() {}, allowRTL() {} },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
  Easing: new Proxy({}, { get: () => (x) => x }),
  LayoutAnimation: { configureNext() {}, Presets: {}, create: () => ({}) },
  UIManager: { setLayoutAnimationEnabledExperimental() {} },
  useWindowDimensions: () => ({ width: WIN.w, height: WIN.h, scale: 3, fontScale: 1 }),
  useColorScheme: () => 'dark',
  Animated, FlatList, SectionList, Modal,
};
const rnModule = new Proxy(RN, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^[A-Z]/.test(k) ? host(k) : undefined)) });

const mutation = () => ({ mutate: () => {}, mutateAsync: async () => {}, isPending: false, isLoading: false, reset: () => {} });
// First-load state for every data hook: nothing yet, loading.
const firstLoad = () => ({
  ...mutation(), data: undefined, isLoading: true, isFetching: true, isError: false, error: null,
  refetch: async () => ({}), fetchNextPage: () => {}, hasNextPage: false, isFetchingNextPage: false,
  items: [], byItem: new Map(),
});
// Real layout maths for the current pass (phone first, then desktop), mirroring
// lib/theme/layout.js, so each screen's desktop branch is rendered too.
const layoutNow = () => {
  const railW = WIN.w < 1024 ? 0 : WIN.w >= 1280 ? 236 : 76;
  return { width: WIN.w, height: WIN.h, railW, contentW: WIN.w - railW, isDesktop: railW > 0, isWide: WIN.w >= 1280, isTablet: false, gutter: railW ? 40 : 16 };
};
const HOOKS = {
  useLayout: () => layoutNow(),
  useSession: () => (WIN.signedIn
    ? { session: { user: { id: '00000000-0000-0000-0000-000000000001', email: 'smoke@example.test' } }, profile: { id: '00000000-0000-0000-0000-000000000001', full_name: 'Smoke Test', is_admin: true }, loading: false }
    : { session: null, profile: null, loading: false }),
  useLocale: () => ({ t: (k) => k, locale: 'en', language: 'en', setLanguage: () => {}, isRTL: false }),
  useMarket: () => ({ market: 'DZ', setMarket: () => {}, ready: true }),
  useQueryClient: () => ({ invalidateQueries: () => {}, setQueryData: () => {}, cancelQueries: async () => {}, getQueryData: () => undefined, prefetchQuery: async () => {} }),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  useNavigation: () => nav,
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
  useScrollToTop: () => {},
  useHeaderHeight: () => 0,
  useBottomTabBarHeight: () => 0,
  useReducedMotion: () => false,
  useMarketClock: () => new Date(2026, 11, 28, 18, 30),
  useHome: () => ({ home: null, now: new Date(2026, 11, 28, 18, 30), here: { centre: null, located: false, city: null }, taste: null, personal: true, isPending: true, isError: false }),
  useHere: () => ({ centre: null, located: false, city: null }),
  useFonts: () => [true],
  useLiveLocation: () => ({ coords: null, status: 'idle' }),
  // Radar: first-load shape (nothing scanned yet).
  useRadarScan: () => ({ origin: null, locationState: 'idle', catalog: { status: 'idle', rows: [], error: null, at: null }, osm: { status: 'idle', items: [], fetchedAt: null, cached: false, error: null }, results: [], scan: async () => {}, locate: async () => null }),
  useRadarAlertsSetting: () => ({ enabled: false, ready: true, setEnabled: async () => {} }),
};
const hookFor = (name) => HOOKS[name] ?? firstLoad;

const genericModule = (spec) => new Proxy({ __esModule: true }, {
  get: (t, k) => {
    if (k in t) return t[k];
    if (typeof k !== 'string') return undefined;
    // A default export from a component file (or a capitalised module) is a component;
    // anything else (expo-constants, a service object) is a deep stub.
    if (k === 'default') return /\/(screens|components)\/|\/[A-Z][^/]*$/.test(spec) || /svg|blur|gradient|image|maps|picker/i.test(spec) ? host(spec) : deep(spec);
    if (k.startsWith('use')) return hookFor(k);
    if (k === 'colors' || k === 'palette') return colorProxy;
    if (['space', 'radius', 'fonts', 'type', 'shadow', 'shadows', 'motion', 'layout', 'sizes'].includes(k)) return num;
    if (k === 'supabase') return { channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {}, from: () => ({}), rpc: async () => ({}), auth: { getSession: async () => ({ data: {} }) } };
    if (/^[A-Z][A-Z0-9_]+$/.test(k)) return deep(k); // CONSTANT lists/maps
    if (/^[A-Z]/.test(k)) return host(k);
    return deep(k);
  },
});

// Compile every screen BEFORE stubbing the module loader (Babel lazily requires its own
// internals, which the stub below would otherwise replace).
const screens = fs.readdirSync('screens').filter((f) => f.endsWith('.js')).sort();
const compiled = new Map(screens.map((f) => [f, compile(path.join('screens', f))]));
// Components that a screen only shows after interaction (a tab, a tap), rendered directly
// with realistic props so they're covered too.
const PARTICIPANTS = [{ userId: 'u1', name: 'Amina', role: 'owner' }, { userId: 'u2', name: 'Yanis', role: 'editor' }];
const COMPONENTS = [
  ['components/coordination/TripMoneyPanel.js', 'TripMoneyPanel', { tripId: 't1', participants: PARTICIPANTS, currency: 'DZD', userId: 'u1', canEdit: true, isParticipant: true }],
  ['components/coordination/TripMoneyPanel.js', 'TripMoneyPanel (not a member)', { tripId: 't1', participants: PARTICIPANTS, currency: 'DZD', userId: 'u9', canEdit: false, isParticipant: false }],
];
const compiledComponents = new Map(COMPONENTS.map(([f]) => [f, compile(f)]));

const REAL_PURE = new Set(['lib/planit/scenario.js', 'lib/money.js', 'lib/geo.js', 'lib/i18n/intl.js', 'lib/coordination/expenses.js'].map((f) => path.join(OUT, f)));
const origLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  // Resolved from the project (the compiled files live in a temp dir with no node_modules).
  if (request === 'react' || request === 'react/jsx-runtime' || request === 'react/jsx-dev-runtime') return origLoad.call(this, require.resolve(request), parent, isMain);
  if (request === 'react-native') return rnModule;
  if (parent && (request.startsWith('.') || request.startsWith('/'))) {
    const base = path.resolve(path.dirname(parent.filename), request);
    const file = base.endsWith('.js') ? base : `${base}.js`;
    if (REAL_PURE.has(file)) return origLoad.call(this, file, parent, isMain);
  }
  if (parent?.filename && REAL_PURE.has(parent.filename)) return origLoad.call(this, request, parent, isMain);
  return genericModule(request);
};

const nav = { navigate() {}, goBack() {}, setOptions() {}, addListener: () => () => {}, replace() {}, reset() {}, push() {}, pop() {}, popToTop() {}, getParent: () => nav, canGoBack: () => true, dispatch() {}, isFocused: () => true };
// Minimal ids for screens that are only ever opened with params (no fake content).
const PARAMS = {
  TripWorkspaceScreen: { tripId: 't1', title: 'Outing' },
  DmThreadScreen: { otherUserId: 'u2', otherName: 'Explorer' },
  PublicProfileScreen: { userId: 'u2' },
  ListingDetailScreen: { id: 'v1', kind: 'venue' },
  CollectionDetailScreen: { collection: { id: 'c1', name: 'Saved', emoji: null } },
  PublicCollectionScreen: { collection: { id: 'c1', name: 'Saved', emoji: null } },
  PlanDetailScreen: { planId: 'p1', plan: { id: 'p1', title: 'Plan', items: [] } },
  BlueprintPreviewScreen: { blueprintId: 'b1', blueprint: { id: 'b1', title: 'Blueprint' } },
  OutingResultScreen: { result: { stops: [] } },
  ListingAnalyticsScreen: { listingId: 'v1', kind: 'venue' },
  FollowListScreen: { userId: 'u2', mode: 'followers' },
  ReviewListingScreen: {},
  AddToPlanScreen: { item: { id: 'v1', kind: 'venue', title: 'Place' } },
  VerifyOtpScreen: { phone: '+213000000000' },
};

globalThis.__DEV__ = true;
let pass = 0, fail = 0;
const results = [];
const origError = console.error; const origWarn = console.warn;
console.error = () => {}; console.warn = () => {};
for (const [pw, ph, tag, signedIn] of [[390, 844, '', false], [1440, 900, ' @desktop', false], [390, 844, ' +auth', true], [1440, 900, ' @desktop+auth', true]]) {
WIN.w = pw; WIN.h = ph; WIN.signedIn = signedIn;
for (const file of screens) {
  const name = file.replace(/\.js$/, '') + tag;
  try {
    const mod = origLoad(compiled.get(file), null, false);
    const Screen = mod.default ?? Object.values(mod).find((v) => typeof v === 'function');
    assert.equal(typeof Screen, 'function', 'no screen component exported');
    const base = file.replace(/\.js$/, '');
    renderToString(React.createElement(Screen, { navigation: nav, route: { name: base, params: PARAMS[base] ?? {} } }));
    pass++; results.push(['PASS', name, '']);
  } catch (e) {
    fail++; results.push(['FAIL', name, String(e?.message ?? e).split('\n')[0].slice(0, 160)]);
  }
}
}
WIN.w = 390; WIN.h = 844; WIN.signedIn = false;
for (const [file, label, props] of COMPONENTS) {
  try {
    const mod = origLoad(compiledComponents.get(file), null, false);
    const C = mod[label.split(' ')[0]] ?? mod.default;
    assert.equal(typeof C, 'function', 'component not exported');
    renderToString(React.createElement(C, props));
    pass++; results.push(['PASS', label, '']);
  } catch (e) {
    fail++; results.push(['FAIL', label, String(e?.message ?? e).split('\n')[0].slice(0, 160)]);
  }
}
console.error = origError; console.warn = origWarn;
Module._load = origLoad;
const w = Math.max(...results.map((r) => r[1].length));
for (const [s, n, m] of results) if (s === 'FAIL' || process.env.SMOKE_VERBOSE) console.log(`  ${s}  ${n.padEnd(w)}  ${m}`);
console.log(`\n${pass} passed, ${fail} failed (${screens.length} screens x phone/desktop x guest/signed-in + ${COMPONENTS.length} components)`);
process.exit(fail ? 1 : 0);
