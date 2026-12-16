// Native: the real notification + device modules (web uses platform.web.js stand-ins).
import * as NotificationsModule from 'expo-notifications';
import * as DeviceModule from 'expo-device';
export const Notifications = NotificationsModule;
export const Device = DeviceModule;
