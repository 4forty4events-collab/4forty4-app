import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { supabase } from '../supabase';

// Device push: register an Expo push token for the signed-in user and turn a tapped
// notification into an in-app navigation. Pairs with the deliver-push edge function
// (which reads push_tokens and sends via Expo). No-ops safely on simulators / where
// the native module is absent, so the app never crashes for lack of push.

// Foreground presentation: show the banner + list entry, play a sound, bump badge.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

// The token this device registered, so sign-out can detach it from that account.
let registeredToken = null;

export async function registerPushToken(userId) {
  // Real phones only: web can't receive Expo push (and would only show a browser prompt).
  if (!userId || Platform.OS === 'web' || !Device.isDevice) return null;
  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (!token) return null;

    // Definer RPC: re-assigns a token a previous account registered on this device.
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
    if (error) return null;
    registeredToken = token;
    return token;
  } catch {
    return null; // permission race, no network, missing native module — never throw
  }
}

// Turn a notification's data payload into a navigation. Mirrors the in-app feed's
// deep-linking: a venue/event id opens Detail (loaded by id+kind); otherwise route
// to the named screen; fall back to the Notifications feed.
export function routeFromPush(navigationRef, data) {
  if (!navigationRef?.isReady?.() || !data) return;
  const venueId = data.venueId ?? null;
  const eventId = data.eventId ?? null;
  if (venueId || eventId) {
    navigationRef.navigate('ListingDetail', {
      id: venueId ?? eventId,
      kind: data.kind ?? (venueId ? 'venue' : 'event'),
    });
    return;
  }
  if (data.route) {
    // The notification's payload arrives spread into the push data (deliver-push), e.g.
    // { tripId } for an outing invite: pass it on as the screen's params.
    const { notificationId, route, venueId: _v, eventId: _e, kind: _k, actorId: _a, ...params } = data;
    void notificationId; void route;
    navigationRef.navigate(data.route, params);
    return;
  }
  navigationRef.navigate('Notifications');
}

// Sign-out: stop this device receiving the previous account's notifications. Must run
// while the old session is still valid (the RPC only deletes the caller's own row).
export async function unregisterPushToken() {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try { await supabase.rpc('unregister_push_token', { p_token: token }); } catch { /* best effort */ }
}
