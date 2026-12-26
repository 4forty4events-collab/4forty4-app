// Render smoke test for TripWorkspaceScreen.
//
// Why this exists: a hook-ordering bug (a useMemo reading a const declared further down)
// white-screened every outing on web and phones while every logic test stayed green.
// This renders the REAL screen source — every hook, memo and render helper runs — with
// react-native, the data hooks and the sub-sheets stubbed, so that class of crash fails
// here instead of on a device.
//
// What it does NOT check: native behaviour, styling, effects (SSR runs no effects), or
// the child sheets' internals (stubbed). It is a "does it render at all" net.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
// Real English copy (with {var} interpolation), so assertions read what users read.
const { STRINGS } = await import(new URL('../lib/i18n/strings.js', import.meta.url).href);
const tEn = (key, vars) => {
  const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), STRINGS.en);
  if (typeof v !== 'string') return key;
  return vars ? v.replace(/\{(\w+)\}/g, (m, n) => (vars[n] != null ? String(vars[n]) : m)) : v;
};
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const babel = require('@babel/core');

// ---- compile the screen to CJS next to the pure modules _build-cjs already emitted
const SRC = 'screens/TripWorkspaceScreen.js';
const { code } = babel.transformFileSync(SRC, {
  babelrc: false, configFile: false,
  plugins: [
    [require.resolve('@babel/plugin-transform-react-jsx'), { runtime: 'classic' }],
    require.resolve('@babel/plugin-transform-modules-commonjs'),
  ],
});
const screenPath = path.join(OUT, SRC);
fs.mkdirSync(path.dirname(screenPath), { recursive: true });
fs.writeFileSync(screenPath, code);

// ---- stubs ---------------------------------------------------------------------------
const React = require('react');
const { renderToString } = require('react-dom/server');

// The screen's tab starts as 'itinerary'; the test steers it to render the chat tab.
let forcedTab = null;
const ReactShim = {
  ...React,
  useState: (init) => React.useState(init === 'itinerary' && forcedTab ? forcedTab : init),
};
ReactShim.default = ReactShim;

const host = (name) => {
  const C = (props) => React.createElement('div', { 'data-c': name }, props?.children ?? null);
  C.displayName = name;
  return C;
};
const FlatList = ({ data = [], renderItem, keyExtractor, ListEmptyComponent }) => React.createElement('div', null,
  data.length
    ? data.map((item, index) => React.createElement(React.Fragment, { key: keyExtractor ? keyExtractor(item, index) : index }, renderItem({ item, index })))
    : (typeof ListEmptyComponent === 'function' ? React.createElement(ListEmptyComponent) : ListEmptyComponent ?? null));
const Modal = ({ visible, children }) => (visible ? React.createElement('div', null, children) : null);

const anyValue = new Proxy({}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 8 : typeof k === 'string' ? 8 : undefined) });
const colorProxy = new Proxy({}, { get: () => '#888888' });

const RN = {
  StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFill: {}, absoluteFillObject: {}, flatten: (s) => s },
  Platform: { OS: 'ios', select: (o) => o.ios ?? o.default },
  Alert: { alert: () => {} },
  FlatList, Modal,
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
};
const rnModule = new Proxy(RN, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^[A-Z]/.test(k) ? host(k) : undefined)) });

const mutation = () => ({ mutate: () => {}, mutateAsync: async () => {}, isPending: false, reset: () => {} });
const fixture = {};
const HOOKS = {
  useSession: () => ({ session: fixture.userId ? { user: { id: fixture.userId } } : null, profile: { is_admin: false } }),
  useLocale: () => ({ t: tEn, locale: 'en', language: 'en' }),
  useQueryClient: () => ({ invalidateQueries: () => {}, setQueryData: () => {}, cancelQueries: async () => {}, getQueryData: () => undefined }),
  useTripItinerary: () => ({ data: fixture.itin, isFetched: fixture.itinFetched ?? true, isError: !!fixture.itinError, offlineSavedAt: fixture.offlineAt ?? null }),
  useTripMessages: () => ({ data: fixture.messages }),
  useTripChatReads: () => ({ data: fixture.reads ?? [] }),
  useTripPresence: () => ({ data: fixture.presence ?? [] }),
  useAlternativesByItem: () => ({ byItem: new Map(), data: [] }),
  usePlanVersion: () => ({ data: 3, refetch: async () => ({ data: 3 }) }),
  useLiveLocation: () => ({ coords: null, status: 'idle' }),
};
const hookFor = (name) => HOOKS[name] ?? (() => ({ ...mutation(), data: undefined, refetch: async () => ({}) }));

// Stand-ins that keep a real component's contract where a test depends on it.
const COMPONENTS = {
  OfflineBanner: ({ savedAt }) => (savedAt ? React.createElement('div', null, `Offline copy saved ${savedAt}`) : null),
};
const genericModule = (spec) => new Proxy({ __esModule: true }, {
  get: (t, k) => {
    if (k in t) return t[k];
    if (typeof k === 'string' && k in COMPONENTS) return COMPONENTS[k];
    if (typeof k !== 'string') return undefined;
    if (k === 'default') return host(spec);
    if (k === 'useOutbox') return () => ({ items: [], push() {} });
    if (k === 'useChatScroll') return () => ({ props: {}, below: false, toEnd() {} });
    if (k === 'composerData' || k === 'keepFocus' || k === 'fitSheet') return {};
    if (k.startsWith('use')) return hookFor(k);
    if (k === 'colors') return colorProxy;
    if (k === 'space' || k === 'radius' || k === 'fonts' || k === 'type') return anyValue;
    if (k === 'CHAT_REACTIONS') return ['👍', '❤️', '😂', '😮', '🙏', '🔥'];
    if (k === 'supabase') return { channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {} };
    if (/^[A-Z]/.test(k)) return host(k);
    return () => null;
  },
});

// Real code for the pure modules the screen computes with; stubs for everything else.
const REAL = new Set(['lib/planit/scenario.js', 'lib/money.js', 'lib/geo.js', 'lib/i18n/intl.js'].map((f) => path.join(OUT, f)));
const origLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'react') return ReactShim;
  if (request === 'react-native') return rnModule;
  if (parent && (request.startsWith('.') || request.startsWith('/'))) {
    const base = path.resolve(path.dirname(parent.filename), request);
    const file = base.endsWith('.js') ? base : `${base}.js`;
    if (REAL.has(file)) return origLoad.call(this, file, parent, isMain);
  }
  if (parent?.filename && REAL.has(parent.filename)) return origLoad.call(this, request, parent, isMain);
  return genericModule(request);
};
const Screen = origLoad(screenPath, null, false).default;

// ---- fixtures --------------------------------------------------------------------------
const ME = 'u-me'; const FRIEND = 'u-friend';
const stop = (id, extra) => ({
  id, tripId: 't1', kind: 'venue', targetId: `v-${id}`, title: `Stop ${id}`, role: 'primary', state: 'upcoming',
  sortOrder: 0, dayDate: '2026-12-15', startTime: null, durationMins: null, estCost: null, pricePerPerson: 900,
  priceEstimated: false, lat: 36.75, lng: 3.05, createdAt: '2026-12-14T10:00:00Z', ...extra,
});
function setFixture({ status = 'live', participants = [ME, FRIEND], userId = ME, isPublic = false } = {}) {
  fixture.userId = userId;
  fixture.itin = {
    trip: { id: 't1', title: 'Smoke', status, isPublic, currency: 'DZD', budget: 5000, market: 'dz' },
    participants: participants.map((u, i) => ({ userId: u, role: i === 0 ? 'owner' : 'editor', name: u === ME ? 'Me' : 'Friend' })),
    items: [
      stop('a', { state: status === 'live' ? 'current' : 'upcoming', startTime: '10:00', durationMins: 60, role: 'must_visit' }),
      stop('b', { sortOrder: 10, kind: 'custom', targetId: null, customPlace: { name: 'Gran’s place' }, pricePerPerson: null, estCost: 300 }),
      stop('c', { sortOrder: 20, state: 'cancelled' }),
      { ...stop('preview-1', { sortOrder: 30 }), isPreview: true },
    ],
  };
  fixture.messages = [
    { id: 'm1', userId: FRIEND, author: { name: 'Friend' }, body: 'Hi', createdAt: '2026-12-14T10:00:00Z', reactions: [{ emoji: '👍', count: 1, mine: true }], pinnedAt: '2026-12-14T10:05:00Z' },
    { id: 'm2', userId: ME, author: { name: 'Me' }, body: 'On my way', replyTo: 'm1', createdAt: '2026-12-14T10:01:00Z', reactions: [] },
    { id: 'm3', userId: ME, author: { name: 'Me' }, body: 'Old reply', replyTo: 'gone', createdAt: '2026-12-14T10:02:00Z', reactions: [] },
    { id: 'm4', isAiResponse: true, body: 'Try this', payload: { kind: 'venue', id: 'v9', title: 'Cheaper spot', for_item: 'a', for_title: 'Stop a' }, createdAt: '2026-12-14T10:03:00Z' },
    { id: 'm5', isAiResponse: true, body: 'Removed X from the plan.', createdAt: '2026-12-14T10:04:00Z' },
  ];
  fixture.reads = [{ userId: FRIEND, lastReadAt: '2026-12-14T11:00:00Z' }];
  fixture.presence = [{ userId: FRIEND, state: 'walking', updatedAt: '2026-12-14T10:00:00Z' }];
}
const nav = { navigate: () => {}, goBack: () => {}, setOptions: () => {}, addListener: () => () => {} };
const render = (tab) => {
  forcedTab = tab;
  try { return renderToString(React.createElement(Screen, { navigation: nav, route: { params: { tripId: 't1', title: 'Smoke', myRole: fixture.userId === ME ? 'owner' : null } } })); }
  finally { forcedTab = null; }
};
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');

// ---- tests -----------------------------------------------------------------------------
let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name, '']); }
  catch (e) { fail++; results.push(['FAIL', name, String(e?.message ?? e).split('\n')[0]]); }
}
const origError = console.error;
console.error = () => {}; // React SSR warnings about stub props are noise here

t('itinerary tab renders a live outing (current, custom, cancelled, saving stops)', () => {
  setFixture();
  const out = text(render('itinerary'));
  assert.match(out, /Stop a/);
  assert.match(out, /Saving…/);
});

t('a saved stop awaiting its real id renders without "Saving…"', () => {
  setFixture();
  fixture.itin.items = fixture.itin.items.map((it) => (it.isPreview ? { ...it, isPreview: false, awaitingId: true } : it));
  const out = text(render('itinerary'));
  assert.match(out, /Stop preview-1/);
  assert.doesNotMatch(out, /Saving…/);
});

t('chat tab renders replies, a missing reply target, pins, reactions and AI cards', () => {
  setFixture();
  const out = text(render('chat'));
  assert.match(out, /Friend: Hi/);
  assert.match(out, /Replying to an earlier message/);
  assert.match(out, /Pinned/);
  assert.match(out, /Seen by Friend/);
});

t('a solo outing shows no head count; with one other person it says two are going', () => {
  setFixture({ participants: [ME] });
  assert.doesNotMatch(text(render('itinerary')), /people going/);
  setFixture({ participants: [ME, FRIEND] });
  assert.match(text(render('itinerary')), /2 people going/);
});

t('completed outing chat is read-only with the record banner', () => {
  setFixture({ status: 'completed' });
  assert.match(text(render('chat')), /This outing has ended/);
});

t('someone not on the outing gets its join page, never the plan or chat', () => {
  setFixture({ userId: 'u-stranger', isPublic: true });
  const out = render('chat');
  assert.match(out, /data-c="OutingWelcome"/); assert.doesNotMatch(text(out), /Stop a/);
});

t('signed-out viewer renders without crashing', () => {
  setFixture({ userId: null, isPublic: true });
  render('itinerary');
  render('chat');
});

console.error = origError;
Module._load = origLoad;
const w = Math.max(...results.map((r) => r[1].length));

t('offline pack: a saved copy renders the plan and hands the banner its saved time', () => {
  setFixture(); const at = new Date(Date.now() - 2 * 3600e3).toISOString(); fixture.offlineAt = at;
  const html = render('itinerary');
  assert.ok(html.includes(at), 'OfflineBanner did not receive savedAt');
  assert.match(text(html), /Stop a/);
  fixture.offlineAt = null;
});
t('live data: the banner gets no saved time', () => {
  setFixture();
  assert.doesNotMatch(text(render('itinerary')), /Offline copy/);
});
t('an outing you can no longer open says so (no empty shell)', () => {
  setFixture(); fixture.itin = { trip: null, participants: [], items: [] };
  assert.match(render('itinerary'), /data-c="OutingWelcome"/); // it says why
});
t('a failed load with no saved copy says it could not be loaded', () => {
  setFixture(); fixture.itin = undefined; fixture.itinError = true;
  assert.match(text(render('itinerary')), /couldn't be loaded/);
  fixture.itinError = false;
});
t('a guest opening an outing link gets its join page, not the outing', () => {
  setFixture({ userId: null });
  assert.doesNotMatch(text(render('itinerary')), /Stop a/);
});

for (const [s, n, m] of results) console.log(`  ${s}  ${n.padEnd(w)}  ${m}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
