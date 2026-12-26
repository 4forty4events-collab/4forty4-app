// How each screen sits on a desktop canvas.
//
// Text-first screens (settings, forms, notifications, threads) read best in a measure
// of ~760 px, so on desktop they're set as a centred column on a slightly deeper
// backdrop: a page, not a stretched phone. Management and collection screens get a
// wider 1120 px stage. Screens with their own desktop composition (Discover, Feed,
// Map, Radar, a listing, an outing workspace, messages, events, the store, search)
// get the full canvas and lay themselves out.
// On phones and tablets this component renders its child untouched.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors, useLayout, READING_MAX, FrameWidthContext } from '../../lib/theme';

const READING = new Set([
  'Settings', 'Notifications', 'About', 'Support', 'Safety', 'HiddenPeople', 'TagRequests',
  'MessageRequests', 'SignIn', 'PhoneEntry', 'VerifyOtp', 'ComposeMoment', 'ComposeStory',
  'CreatePlan', 'AddToPlan', 'OrganizerProfileEditor', 'FollowList', 'Activity', 'CreateDrop',
  'ParseListingTest', 'ImportPlaces', 'Calendar', 'DmThread', 'Architect', 'OutingResult',
  'PlanDetail', 'BlueprintPreview', 'ReviewListing',
]);
const MEDIUM = new Set([
  'CollectionDetail', 'PublicCollection', 'PublicProfile', 'Plans', 'Blueprints',
  'ListingAnalytics', 'Inbox', 'MerchOrders', 'MerchManager', 'Manage', 'SeedVenues',
  'Harvest', 'AdminIngest', 'OrganizerHub', 'Organisers', 'Organiser', 'FindEvents', 'Agencies',
]);
const MEDIUM_MAX = 1120;

export function frameWidthFor(routeName) {
  if (READING.has(routeName)) return READING_MAX;
  if (MEDIUM.has(routeName)) return MEDIUM_MAX;
  return null;
}

export function DesktopFrame({ routeName, children }) {
  const { isDesktop, contentW } = useLayout();
  const max = frameWidthFor(routeName);
  if (!isDesktop || !max || contentW <= max + 40) return children;
  return (
    <View style={styles.backdrop}>
      <View style={[styles.column, { maxWidth: max }]}>
        <FrameWidthContext.Provider value={max}>{children}</FrameWidthContext.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', backgroundColor: colors.bgFrame },
  column: {
    flex: 1, width: '100%', backgroundColor: colors.bgBase,
    borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.line,
  },
});
