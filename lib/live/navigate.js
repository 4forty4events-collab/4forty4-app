import { Alert, Linking, Platform } from 'react-native';

// Hand a stop off to a real navigation app and come straight back.
//
// We do not draw a route ourselves: turn-by-turn is a solved problem and the phone
// already has an app the user trusts for it. Purday's job is to know WHERE next and get
// out of the way — which is also the §1 rule about the app's purpose being to get you
// out of the door.
//
// Only apps actually installed are offered: canOpenURL is checked before listing, so we
// never present a choice that dead-ends.

function coordsOf(stop) {
  if (stop?.lat == null || stop?.lng == null) return null;
  return { lat: stop.lat, lng: stop.lng };
}

const PROVIDERS = [
  {
    id: 'apple',
    label: 'Apple Maps',
    ios: true,
    url: ({ lat, lng }, label) => `maps://?daddr=${lat},${lng}&q=${encodeURIComponent(label ?? '')}`,
  },
  {
    id: 'google',
    label: 'Google Maps',
    url: ({ lat, lng }) => `comgooglemaps://?daddr=${lat},${lng}&directionsmode=walking`,
    web: ({ lat, lng }) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  },
  {
    id: 'waze',
    label: 'Waze',
    url: ({ lat, lng }) => `waze://?ll=${lat},${lng}&navigate=yes`,
    web: ({ lat, lng }) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
  },
];

export async function availableNavApps(stop) {
  const c = coordsOf(stop);
  if (!c) return [];
  const out = [];
  for (const p of PROVIDERS) {
    if (p.ios && Platform.OS !== 'ios') continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      if (await Linking.canOpenURL(p.url(c, stop.title))) { out.push(p); continue; }
    } catch { /* canOpenURL throws on some schemes; fall through to the web form */ }
    if (p.web) out.push(p);
  }
  return out;
}

export async function openInNavApp(provider, stop) {
  const c = coordsOf(stop);
  if (!c) return false;
  const primary = provider.url(c, stop.title);
  try {
    if (await Linking.canOpenURL(primary)) { await Linking.openURL(primary); return true; }
  } catch { /* fall through */ }
  if (provider.web) { await Linking.openURL(provider.web(c)); return true; }
  return false;
}

// The whole flow: offer what's installed, open the choice. Single install falls straight
// through without an unnecessary menu.
export async function navigateToStop(stop) {
  const apps = await availableNavApps(stop);
  if (!apps.length) {
    // No coordinates, or nothing installed — the venue's own map link is the fallback.
    if (stop?.googleMapsUrl) { Linking.openURL(stop.googleMapsUrl); return; }
    Alert.alert('No location', 'This stop has no coordinates to navigate to.');
    return;
  }
  if (apps.length === 1) { openInNavApp(apps[0], stop); return; }
  Alert.alert('Navigate to ' + (stop.title ?? 'this stop'), null, [
    ...apps.map((a) => ({ text: a.label, onPress: () => openInNavApp(a, stop) })),
    { text: 'Cancel', style: 'cancel' },
  ]);
}

export function callVenue(phone) {
  if (!phone) return;
  Linking.openURL(`tel:${String(phone).replace(/\s+/g, '')}`).catch(() => {});
}

export function openLink(url) {
  if (!url) return;
  Linking.openURL(url).catch(() => {});
}
