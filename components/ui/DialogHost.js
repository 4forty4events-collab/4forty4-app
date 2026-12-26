import React, { useCallback, useEffect, useState } from 'react';
import { fitSheet } from './KeyboardAwareView';
import { Modal, View, Pressable, Platform, StyleSheet } from 'react-native';
import { AppText, colors, radius, space, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { setDialogPresenter } from '../../lib/webAlert';

// The web app's dialog. Every Alert.alert call on web lands here (see lib/webAlert.js).
// Dialogs queue, so a second one waits for the first to be answered. Escape and the
// backdrop mean "cancel"; when a dialog offers no cancel, they simply close it.
export function DialogHost() {
  const { t } = useLocale();
  const [queue, setQueue] = useState([]);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    return setDialogPresenter((d) => setQueue((q) => [...q, d]));
  }, []);

  const answer = useCallback((button) => {
    setQueue((q) => q.slice(1));
    button?.onPress?.();
  }, []);

  const d = queue[0];
  if (!d) return null;
  const cancel = d.buttons.find((b) => b.style === 'cancel') ?? null;
  const actions = d.buttons.filter((b) => b.style !== 'cancel');
  const single = actions.length === 0 ? (cancel ?? { text: t('mom.ok') }) : null;
  const dismiss = () => answer(cancel ?? (actions.length === 0 ? single : null));
  // Two short buttons sit side by side; menus stack.
  const sideBySide = actions.length === 1 && !!cancel;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={dismiss} accessible={false} tabIndex={-1} aria-hidden />
        <View style={styles.card} role="alertdialog" aria-modal aria-label={[d.title, d.message].filter(Boolean).join('. ')}>
          {d.title ? <AppText variant="heading" style={styles.title}>{d.title}</AppText> : null}
          {d.message ? <AppText variant="body" color={colors.textLo} style={styles.message}>{d.message}</AppText> : null}
          <View style={[styles.actions, sideBySide && styles.row]}>
            {single ? <DialogButton button={single} primary onPress={() => answer(single)} /> : null}
            {sideBySide ? <DialogButton button={cancel} flex onPress={() => answer(cancel)} /> : null}
            {actions.map((b, i) => (
              <DialogButton key={`${b.text}-${i}`} button={b} flex={sideBySide} primary={actions.length === 1} onPress={() => answer(b)} />
            ))}
            {!sideBySide && !single && cancel ? <DialogButton button={cancel} quiet onPress={() => answer(cancel)} /> : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function DialogButton({ button, onPress, primary, quiet, flex }) {
  const danger = button.style === 'destructive';
  const fg = danger ? colors.danger : primary ? colors.onAccent : quiet ? colors.textLo : colors.textHi;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }) => [
        styles.btn, flex && styles.flex, quiet && styles.quiet,
        primary && !danger && styles.primary, danger && styles.danger,
        (pressed || hovered) && styles.active,
      ]}
    >
      <AppText variant="label" color={fg} style={styles.btnText}>{button.text}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: tint(colors.shade, 0.72) },
  card: { ...fitSheet, width: '100%', maxWidth: 420, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  title: { marginBottom: space.xs },
  message: { lineHeight: 21 },
  actions: { gap: space.sm, marginTop: space.lg },
  row: { flexDirection: 'row' },
  flex: { flex: 1 },
  btn: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.base, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated2 },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  danger: { borderColor: colors.danger, backgroundColor: 'transparent' },
  quiet: { backgroundColor: 'transparent', borderColor: 'transparent' },
  active: { opacity: 0.85 },
  btnText: { textAlign: 'center' },
});
