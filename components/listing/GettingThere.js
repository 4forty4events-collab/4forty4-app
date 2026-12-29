// Getting there: how far a place is and one tap into real directions.
//
// Purday doesn't run transport, so it hands off to the routing app the traveller
// already trusts, with the travel mode already chosen. Distance is the straight
// line from YOUR position (computed on the device, never sent anywhere) and is
// labelled as such; the walking time is an estimate at city pace and only shown
// when walking is plausible. Nothing here invents a fare, an ETA or a ride.
//
// "Show to a driver": a full-screen, high-contrast card with the place's name and
// address in large type and "please take me here" in Arabic and French, for the
// moment a visitor can't pronounce or spell where they're going. Fixed phrases,
// works offline, nothing is sent anywhere.
import React, { useState } from 'react';
import { View, Pressable, StyleSheet, Linking, Modal, ScrollView, Platform } from 'react-native';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocation } from '../../providers/LocationProvider';
import { haversineM, formatDistance, walkMinutes } from '../../lib/geo';
import { nearestStation, stationName } from '../../lib/travel/stations';
import { streetAddress } from '../../lib/format';
import { useLocale } from '../../providers/LocaleProvider';

const MODES = [
  { mode: 'walking', label: 'travel.modeWalk', icon: 'walk' },
  { mode: 'transit', label: 'travel.modeTransit', icon: 'bus' },
  { mode: 'driving', label: 'travel.modeDrive', icon: 'car' },
];

const ASK_AR = 'من فضلك، خذني إلى هذا المكان';
const ASK_FR = "S'il vous plaît, emmenez-moi ici.";

// Web clipboard only (no clipboard package in the app); on native the address text is
// selectable, so the Copy button is simply not shown there.
const CAN_COPY = Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.clipboard;
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
const INK = '#17221A';

export function directionsUrl({ lat, lng, query }, mode) {
  const dest = lat != null && lng != null ? `${lat},${lng}` : encodeURIComponent(query ?? '');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=${mode}`;
}

export function GettingThere({ item, style }) {
  const { coords } = useLocation();
  const { t, language } = useLocale();
  const lat = item.latitude ?? null;
  const lng = item.longitude ?? null;
  const query = item.address || [item.venueName ?? item.title, item.city].filter(Boolean).join(', ');
  if ((lat == null || lng == null) && !query) return null;

  const [driverOpen, setDriverOpen] = useState(false);
  const [copyNote, setCopyNote] = useState(null);
  const placeName = item.venueName ?? item.title;
  const address = streetAddress(item.address) || (item.city ?? null);
  const onCopy = async () => {
    const ok = await copyText([placeName, address].filter(Boolean).join('\n'));
    setCopyNote(ok ? t('travel.copied') : t('travel.copyFailed'));
    setTimeout(() => setCopyNote(null), 2200);
  };

  const meters = coords && lat != null ? haversineM(coords, { lat, lng }) : null;
  const walk = walkMinutes(meters);
  const stop = nearestStation(item);

  return (
    <View style={[styles.wrap, style]} accessibilityRole="summary">
      <AppText variant="heading" accessibilityRole="header">{t('travel.gettingThere')}</AppText>
      {meters != null ? (
        <AppText variant="bodyMed" color={colors.textHi}>
          {t('travel.fromYou', { d: formatDistance(meters) })}
          {walk ? <AppText variant="body" color={colors.textLo}>{`  ·  ${t('travel.walkMins', { n: walk })}`}</AppText> : null}
        </AppText>
      ) : lat != null && !coords ? (
        <AppText variant="meta" color={colors.textLo}>{t('travel.locationOff')}</AppText>
      ) : null /* a town without an address has no distance, location on or off */}
      {meters != null ? <AppText variant="caption" color={colors.textMute}>{t('travel.straightLine')}</AppText> : null}
      {stop ? (
        <AppText variant="body" color={colors.textHi}>{t(`travel.near_${stop.kind}`, { x: stationName(stop, language), n: walkMinutes(stop.distM) })}</AppText>
      ) : null}
      <View style={styles.modes}>
        {MODES.map((m) => (
          <Pressable
            key={m.mode}
            onPress={() => Linking.openURL(directionsUrl({ lat, lng, query }, m.mode))}
            accessibilityRole="link"
            accessibilityLabel={t('travel.directionsA11y', { mode: t(m.label) })}
            style={({ hovered, pressed }) => [styles.mode, (hovered || pressed) && styles.modeOn]}
          >
            <Icon name={m.icon} size={16} color={colors.accent2} />
            <AppText variant="label" color={colors.textHi}>{t(m.label)}</AppText>
          </Pressable>
        ))}
      </View>
      <AppText variant="caption" color={colors.textMute}>{t('travel.opensMaps')}</AppText>

      <View style={styles.helpRow}>
        <Pressable accessibilityRole="button" onPress={() => setDriverOpen(true)} style={({ hovered, pressed }) => [styles.driverBtn, (hovered || pressed) && styles.driverBtnOn]}>
          <AppText variant="bodySemi" color={colors.textHi}>{t('travel.showDriver')}</AppText>
        </Pressable>
        {address && CAN_COPY ? (
          <Pressable accessibilityRole="button" onPress={onCopy} hitSlop={8} style={styles.copyBtn}>
            <AppText variant="bodySemi" color={colors.accent2}>{t('travel.copyAddress')}</AppText>
          </Pressable>
        ) : null}
      </View>
      {copyNote ? <AppText variant="meta" color={colors.textLo} role="status" aria-live="polite">{copyNote}</AppText> : null}

      <Modal visible={driverOpen} animationType="fade" onRequestClose={() => setDriverOpen(false)}>
        <ScrollView style={styles.cardBg} contentContainerStyle={styles.card}>
          <AppText style={styles.cardAsk} lang="ar">{ASK_AR}</AppText>
          <AppText style={styles.cardAskFr} lang="fr">{ASK_FR}</AppText>
          <View style={styles.cardRule} />
          <AppText style={styles.cardPlace} selectable>{placeName}</AppText>
          {address ? <AppText style={styles.cardAddress} selectable>{address}</AppText> : null}
          <Pressable accessibilityRole="button" onPress={() => setDriverOpen(false)} style={styles.cardClose}>
            <AppText style={styles.cardCloseText}>{t('travel.close')}</AppText>
          </Pressable>
        </ScrollView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: space.xl },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 4 },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line },
  modeOn: { backgroundColor: colors.bgElevated2 },
  helpRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.lg, marginTop: space.sm },
  driverBtn: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center' },
  driverBtnOn: { backgroundColor: colors.bgElevated2 },
  copyBtn: { minHeight: 44, justifyContent: 'center' },
  // The driver card is reversed on purpose: black on white reads best in sunlight and
  // from a driver's seat.
  cardBg: { backgroundColor: '#FFFFFF' },
  card: { flexGrow: 1, justifyContent: 'center', padding: 28, gap: 14, maxWidth: 760, width: '100%', alignSelf: 'center' },
  cardAsk: { color: INK, fontSize: 30, lineHeight: 46, textAlign: 'right', writingDirection: 'rtl', fontFamily: 'IBMPlexSansArabic_600SemiBold' },
  cardAskFr: { color: INK, fontSize: 22, lineHeight: 30, fontFamily: fonts.bodyMed },
  cardRule: { height: 2, backgroundColor: '#DEDDCE', marginVertical: 6 },
  cardPlace: { color: INK, fontSize: 40, lineHeight: 48, fontFamily: fonts.display },
  cardAddress: { color: INK, fontSize: 24, lineHeight: 32, fontFamily: fonts.body },
  cardClose: { alignSelf: 'flex-start', marginTop: 18, minHeight: 48, paddingHorizontal: 22, borderRadius: radius.sm, borderWidth: 2, borderColor: INK, justifyContent: 'center' },
  cardCloseText: { color: INK, fontSize: 18, fontFamily: fonts.bodySemi },
});
