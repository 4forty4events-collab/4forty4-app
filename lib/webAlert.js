import { Alert, Platform } from 'react-native';

// react-native-web ships Alert.alert as a no-op. On web this routes every existing
// Alert.alert call to <DialogHost> (components/ui/DialogHost.js): one in-app dialog, in
// the app's language, that lists all the choices at once. Native is untouched.
//
// Before the host mounts (or if it ever fails to), the browser's own dialogs are the
// fallback, so an error message is never lost.
let present = null;
export function setDialogPresenter(fn) {
  present = fn;
  return () => { if (present === fn) present = null; };
}

export function webAlert(title, message, buttons) {
  if (typeof window === 'undefined') return;
  const list = (Array.isArray(buttons) ? buttons : []).filter(Boolean);
  if (present) { present({ title, message, buttons: list }); return; }

  const text = [title, message].filter(Boolean).join('\n\n');
  const cancel = list.find((b) => b.style === 'cancel') ?? null;
  const actions = list.filter((b) => b.style !== 'cancel');
  if (actions.length === 0 || (actions.length === 1 && !cancel)) {
    window.alert(text);
    (actions[0] ?? cancel)?.onPress?.();
    return;
  }
  for (const a of actions) {
    if (window.confirm(actions.length === 1 ? text : `${text}\n\n${a.text}?`)) { a.onPress?.(); return; }
  }
  cancel?.onPress?.();
}

export function installWebAlert() {
  if (Platform.OS === 'web') Alert.alert = webAlert;
}
