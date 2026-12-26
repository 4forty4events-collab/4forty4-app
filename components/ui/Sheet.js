import React from 'react';
import {
  Modal, View, Pressable, StyleSheet, KeyboardAvoidingView, Platform,
  TouchableWithoutFeedback, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fitSheet } from './KeyboardAwareView';
import { AppText, colors, radius, space, tint } from '../../lib/theme';

const IS_WEB = Platform.OS === 'web';

// Native-only tap-to-dismiss: on web a click wrapper blurs the focused TextInput on
// every click (see CreateTripModal), so we skip it there. On iOS/Android tapping the
// sheet's empty space closes the keyboard while the backdrop Pressable still closes
// the sheet itself (child taps take priority over this parent handler).
function NativeDismiss({ children }) {
  if (IS_WEB) return children;
  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <View style={styles.fill}>{children}</View>
    </TouchableWithoutFeedback>
  );
}

// Dark bottom-sheet modal. Tap-outside on the backdrop closes; KeyboardAvoidingView
// lifts the sheet above the keyboard (iOS padding; Android relies on adjustResize, so
// no behavior). `title` is optional.
export function Sheet({ visible, onClose, title, children, avoidKeyboard = true }) {
  const insets = useSafeAreaInsets();
  const body = (
    <NativeDismiss>
      <Pressable style={styles.backdrop} onPress={onClose} />
      {/* Bottom padding clears the home indicator, but never drops below the base. */}
      <View style={[styles.sheet, { paddingBottom: Math.max(space.xxl, insets.bottom + space.md) }]}>
        <View style={styles.handle} />
        {title ? <AppText variant="title" style={styles.title}>{title}</AppText> : null}
        {children}
      </View>
    </NativeDismiss>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {avoidKeyboard ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {body}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.fill}>{body}</View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The backdrop covers the whole screen; the sheet sits at the bottom, full width on a
  // phone and a centred 600 px column on a desktop (it stretched edge to edge at 1440).
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { ...fitSheet, marginTop: 'auto', width: '100%', maxWidth: 600, alignSelf: 'center', backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, padding: space.lg, paddingBottom: space.xxl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.base },
  title: { marginBottom: space.sm },
});
