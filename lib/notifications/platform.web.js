// Web: Purday has no web push or scheduled local notifications (delivery is native FCM).
// These stand-ins report that plainly — permission "denied", scheduling unavailable —
// instead of loading expo-notifications (+ ua-parser-js, ~60 KB) into the first load
// and prompting for a browser permission that could never be used.
const unavailable = () => Promise.reject(new Error('Notifications are not available on the web version of Purday.'));
export const Notifications = {
  AndroidImportance: { DEFAULT: 3 },
  setNotificationHandler: () => {},
  getPermissionsAsync: async () => ({ status: 'denied', granted: false, canAskAgain: false }),
  requestPermissionsAsync: async () => ({ status: 'denied', granted: false, canAskAgain: false }),
  setNotificationChannelAsync: async () => null,
  getExpoPushTokenAsync: unavailable,
  scheduleNotificationAsync: unavailable,
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  getLastNotificationResponseAsync: async () => null,
};
export const Device = { isDevice: false };
