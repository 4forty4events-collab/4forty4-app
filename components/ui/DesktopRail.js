// Desktop navigation rail — the app frame on large screens.
//
// On phones navigation is a thumb-reach pod of five tabs, and everything else is a
// push. On desktop that hides most of Purday behind taps, so the rail lays the whole
// product out at once: the five spaces, the ways to explore (search, map, radar,
// tonight), your own things (notifications, messages, calendar), the store, and —
// for admins only — the curation tools. It stays put across every screen, so moving
// between sections never feels like "going back".
//
// Full rail (>= 1280 px): icon + label. Compact rail (1024–1279): icons with
// accessible names and a hover/focus tooltip-free label beneath (kept short).
import React from 'react';
import { View, Pressable, ScrollView, StyleSheet, Platform } from 'react-native';
import { AppText, colors, fonts, RAIL } from '../../lib/theme';
import { NAV_ICONS } from './NavIcons';
import { Icon } from './Icon';
import { BrandLogo } from '../common/BrandLogo';
import { useSession } from '../../providers/SessionProvider';
import { useMarket } from '../../providers/MarketProvider';
import { marketLabel } from '../../lib/markets';
import { useUnreadCount } from '../../lib/notifications/hooks';
import { useAllUnread } from '../../lib/social/groupHooks';
import { useLocale } from '../../providers/LocaleProvider';

// Where each rail entry goes. `tab` entries live in the bottom-tab navigator.
const SPACES = [
  { key: 'BrowseTab', label: 'Discover', tab: true },
  { key: 'FeedTab', label: 'Feed', tab: true },
  { key: 'TripsTab', label: 'Outings', tab: true },
  { key: 'SavedTab', label: 'Saved', tab: true },
  { key: 'ProfileTab', label: 'You', tab: true },
];
const EXPLORE = [
  { key: 'Search', label: 'Search', icon: 'search' },
  { key: 'Now', label: 'Right now', icon: 'compass' },
  { key: 'Nearby', label: 'Map', icon: 'map' },
  { key: 'Radar', label: 'Radar', icon: 'radar' },
  { key: 'DailyPulse', label: 'Events', icon: 'ticket' },
  { key: 'Architect', label: 'Plan an outing', icon: 'route' },
  { key: 'Blueprints', label: 'Blueprints', icon: 'grid' },
];
const MINE = [
  { key: 'Notifications', label: 'Notifications', icon: 'bell', badge: 'notif' },
  { key: 'Conversations', label: 'Messages', icon: 'comment', badge: 'dm' },
  { key: 'Calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'Settings', label: 'Settings', icon: 'settings' },
];
const STORE = [{ key: 'Merch', label: 'Store', icon: 'bag' }];
const ADMIN = [
  { key: 'Manage', label: 'Manage', icon: 'list' },
  { key: 'FindEvents', label: 'Find events', icon: 'ticket' },
  { key: 'Agencies', label: 'Agencies', icon: 'route' },
  { key: 'Inbox', label: 'Content review', icon: 'flag' },
  { key: 'MerchManager', label: 'Store manager', icon: 'edit' },
];

export function DesktopRail({ width, current, onNavigate }) {
  const compact = width < RAIL.full;
  const { t, language } = useLocale();
  const navLabel = (s) => { const v = t(`nav.${s}`); return v === `nav.${s}` ? s : v; };
  const { session, profile } = useSession();
  const { market } = useMarket();
  const userId = session?.user?.id ?? null;
  const { data: unread = 0 } = useUnreadCount(userId);
  const dmUnread = useAllUnread(userId);
  const isAdmin = !!profile?.is_admin;

  const item = (e, group) => {
    const active = current === e.key;
    const TabIcon = e.tab ? NAV_ICONS[e.key] : null;
    const n = e.badge === 'notif' ? unread : e.badge === 'dm' ? dmUnread : 0;
    const badge = n > 0 ? (n > 99 ? '99+' : String(n)) : null;
    const label = navLabel(e.label);
    const name = badge ? `${label}, ${t('nav.unread', { n: badge })}` : label;
    return (
      <Pressable
        key={`${group}:${e.key}`}
        onPress={() => onNavigate(e)}
        accessibilityRole="link"
        accessibilityLabel={name}
        aria-current={active ? 'page' : undefined}
        style={({ hovered, focused, pressed }) => [
          styles.item,
          compact && styles.itemCompact,
          (hovered || pressed) && styles.itemHover,
          active && styles.itemOn,
          focused && styles.itemFocus,
        ]}
      >
        <View style={styles.iconBox}>
          {TabIcon ? <TabIcon active={active} size={22} /> : <Icon name={e.icon} size={20} color={active ? colors.onMark : colors.textLo} />}
          {badge && compact ? <View style={styles.dot} /> : null}
        </View>
        {compact ? (
          <AppText variant="caption" color={active ? colors.onMark : colors.textMute} numberOfLines={1} style={styles.compactLabel}>
            {label.split(' ')[0]}
          </AppText>
        ) : (
          <>
            <AppText variant="bodyMed" color={active ? colors.onMark : colors.textHi} numberOfLines={1} style={{ flex: 1 }}>{label}</AppText>
            {badge ? <View style={styles.badge}><AppText variant="caption" color={colors.onAccent}>{badge}</AppText></View> : null}
          </>
        )}
      </Pressable>
    );
  };

  const section = (title, list, group) => (
    <View style={styles.section} key={group}>
      {!compact && title ? <AppText variant="caption" color={colors.textMute} style={styles.sectionTitle}>{title}</AppText> : null}
      {compact && title ? <View style={styles.sep} /> : null}
      {list.map((e) => item(e, group))}
    </View>
  );

  return (
    <View
      style={[styles.rail, { width }]}
      accessibilityRole={Platform.OS === 'web' ? 'navigation' : undefined}
      aria-label={navLabel('Main navigation')}
    >
      <View style={[styles.brand, compact && styles.brandCompact]}>
        <View style={styles.lockup}>
          <BrandLogo variant="symbol" size="md" />
          {compact ? null : <AppText style={styles.wordmark} accessibilityRole="header">PURDAY</AppText>}
        </View>
        {!compact && market ? <AppText variant="caption" color={colors.textMute}>{language === 'en' ? marketLabel(market) : marketLabel(market, language)}</AppText> : null}
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {section(null, SPACES, 'spaces')}
        {section(navLabel('Explore'), EXPLORE, 'explore')}
        {userId ? section(navLabel('Yours'), MINE, 'mine') : null}
        {section(navLabel('Store'), STORE, 'store')}
        {isAdmin ? section('Admin', ADMIN, 'admin') : null}
        {!userId ? (
          <View style={styles.section}>
            {item({ key: 'SignIn', label: 'Sign in', icon: 'user' }, 'auth')}
          </View>
        ) : null}
        <View style={styles.section}>
          {item({ key: 'Support', label: 'Help & support', icon: 'help' }, 'foot')}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { backgroundColor: colors.bgFrame, borderEndWidth: 1, borderEndColor: colors.line, height: '100%' },
  brand: { paddingHorizontal: 22, paddingTop: 26, paddingBottom: 18, gap: 6 },
  brandCompact: { paddingHorizontal: 0, alignItems: 'center' },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Set like the wordmark in the logo: wide capitals, wide spacing.
  wordmark: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 24, color: colors.textHi, letterSpacing: 3.5 },
  scroll: { paddingBottom: 24 },
  section: { paddingHorizontal: 10, paddingTop: 6, gap: 2 },
  sectionTitle: { paddingHorizontal: 12, paddingTop: 14, paddingBottom: 4 },
  sep: { height: 1, backgroundColor: colors.line, marginHorizontal: 14, marginVertical: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42, paddingHorizontal: 12, borderRadius: 3, borderWidth: 1, borderColor: 'transparent' },
  itemCompact: { flexDirection: 'column', gap: 2, paddingHorizontal: 0, paddingVertical: 8, minHeight: 56, justifyContent: 'center' },
  itemHover: { backgroundColor: colors.bgElevated2 },
  itemOn: { backgroundColor: colors.mark, borderColor: colors.mark },
  itemFocus: { borderColor: colors.accent2 },
  iconBox: { width: 26, height: 24, alignItems: 'center', justifyContent: 'center' },
  compactLabel: { fontSize: 11 },
  badge: { minWidth: 22, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 0, end: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
