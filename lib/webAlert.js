import { Alert, Platform } from 'react-native';

// react-native-web ships Alert.alert as a no-op. On web that silently swallowed every
// error message and made every choice dialog (Plan B vs new stop, cancel a stop, end the
// outing...) a dead button. This maps Alert.alert onto the browser's own dialogs so the
// same call sites work everywhere. Native is untouched.
//
//   no buttons / one button   -> window.alert, then that button's onPress
//   one action + cancel       -> window.confirm
//   several actions           -> one confirm per action, first "OK" wins, else cancel
export function webAlert(title, message, buttons) {
  if (typeof window === 'undefined') return;
  const text = [title, message].filter(Boolean).join('\n\n');
  const list = Array.isArray(buttons) ? buttons : [];
  const cancel = list.find((b) => b?.style === 'cancel') ?? null;
  const actions = list.filter((b) => b && b.style !== 'cancel');

  if (actions.length === 0 || (actions.length === 1 && !cancel)) {
    window.alert(text);
    (actions[0] ?? cancel)?.onPress?.();
    return;
  }
  if (actions.length === 1) {
    if (window.confirm(text)) actions[0].onPress?.();
    else cancel?.onPress?.();
    return;
  }
  for (const a of actions) {
    if (window.confirm(`${text}\n\n${a.text}?`)) { a.onPress?.(); return; }
  }
  cancel?.onPress?.();
}

export function installWebAlert() {
  if (Platform.OS === 'web') Alert.alert = webAlert;
}
