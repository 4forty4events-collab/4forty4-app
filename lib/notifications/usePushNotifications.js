import { useEffect } from 'react';
import { Notifications } from './platform';
import { useSession } from '../../providers/SessionProvider';
import { registerPushToken, routeFromPush } from './push';
import { alertThatOpenedTheApp, onAlertPressed, refreshAlerts } from './webPush';

// Wires device push into the app: registers a token whenever a user is signed in,
// and routes taps (both while running and from a cold start) into the right screen.
// Mounted once, inside the navigation + session context. navigationRef is the
// NavigationContainer ref so we can navigate from outside the component tree.
export function usePushNotifications(navigationRef) {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (userId) { registerPushToken(userId).catch(() => {}); refreshAlerts(); }
  }, [userId]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      routeFromPush(navigationRef, resp?.notification?.request?.content?.data);
    });
    // App opened by tapping a notification from a cold start.
    Notifications.getLastNotificationResponseAsync()
      .then((resp) => { if (resp) routeFromPush(navigationRef, resp.notification.request.content.data); })
      .catch(() => {});
    return () => sub.remove();
  }, [navigationRef]);

  // The website's own alerts (webPush.web.js). One that opened Purday waits for the screens to exist.
  useEffect(() => {
    let live = true; const stop = onAlertPressed((d) => routeFromPush(navigationRef, d));
    alertThatOpenedTheApp().then(async (d) => {
      for (let i = 0; d && live && i < 60; i += 1) { if (navigationRef.isReady?.()) { routeFromPush(navigationRef, d); return; } await new Promise((r) => setTimeout(r, 250)); }
    });
    return () => { live = false; stop(); };
  }, [navigationRef]);
}
