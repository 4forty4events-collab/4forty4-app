// Getting there: how far a place is and one tap into real directions.
//
// Purday doesn't run transport, so it hands off to the routing app the traveller
// already trusts, with the travel mode already chosen. Distance is the straight
// line from YOUR position (computed on the device, never sent anywhere) and is
// labelled as such; the walking time is an estimate at city pace and only shown
// when walking is plausible. Nothing here invents a fare, an ETA or a ride.
import React from 'react';
import { View, Pressable, StyleSheet, Linking } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocation } from '../../providers/LocationProvider';
import { haversineM, formatDistance, walkMinutes } from '../../lib/geo';

const MODES = [
  { mode: 'walking', label: 'Walk', icon: 'directions' },
  { mode: 'transit', label: 'Public transport', icon: 'map' },
  { mode: 'driving', label: 'Drive / taxi', icon: 'pin' },
];

export function directionsUrl({ lat, lng, query }, mode) {
  const dest = lat != null && lng != null ? `${lat},${lng}` : encodeURIComponent(query ?? '');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=${mode}`;
}

export function GettingThere({ item, style }) {
  const { coords } = useLocation();
  const lat = item.latitude ?? null;
  const lng = item.longitude ?? null;
  const query = item.address || [item.venueName ?? item.title, item.city].filter(Boolean).join(', ');
  if ((lat == null || lng == null) && !query) return null;

  const meters = coords && lat != null ? haversineM(coords, { lat, lng }) : null;
  const walk = walkMinutes(meters);

  return (
    <View style={[styles.wrap, style]} accessibilityRole="summary">
      <AppText variant="caption" color={colors.textMute}>GETTING THERE</AppText>
      {meters != null ? (
        <AppText variant="bodyMed" color={colors.textHi}>
          {formatDistance(meters)} from you
          {walk ? <AppText variant="body" color={colors.textLo}>{`  ·  ≈ ${walk} min walk`}</AppText> : null}
        </AppText>
      ) : (
        <AppText variant="label" color={colors.textLo}>Turn on location to see how far it is.</AppText>
      )}
      {meters != null ? <AppText variant="caption" color={colors.textMute}>Straight-line distance; the route will be longer.</AppText> : null}
      <View style={styles.modes}>
        {MODES.map((m) => (
          <Pressable
            key={m.mode}
            onPress={() => Linking.openURL(directionsUrl({ lat, lng, query }, m.mode))}
            accessibilityRole="link"
            accessibilityLabel={`${m.label} directions in Google Maps`}
            style={({ hovered, pressed }) => [styles.mode, (hovered || pressed) && styles.modeOn]}
          >
            <Icon name={m.icon} size={16} color={colors.accent2} />
            <AppText variant="label" color={colors.textHi}>{m.label}</AppText>
          </Pressable>
        ))}
      </View>
      <AppText variant="caption" color={colors.textMute}>Opens Google Maps with the route.</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, padding: space.base, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 4 },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  modeOn: { backgroundColor: colors.bgElevated2 },
});
