import React from 'react';
import { View, Modal, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';

// Copying a blueprint into a new outing.
//
// clone_trip is ONE server call that reports no progress. An earlier version walked a
// three-step checklist on a timer and ticked steps the app had no evidence were done.
// Now: while the call runs, a spinner and a plain description of what is happening;
// the tick appears only after the server has answered with the new outing (`done`).
export function CloneProgress({ visible, title, done }) {
  const { t } = useLocale();
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityLiveRegion="polite" role="status">
          {done
            ? <View style={styles.mark}><Icon name="check" size={22} color={colors.accent} strokeWidth={2.4} /></View>
            : <ActivityIndicator size="large" color={colors.accent} accessibilityLabel={t('clone.copying')} />}
          {title ? <AppText variant="title" color={colors.textHi} numberOfLines={2} style={styles.title}>{title}</AppText> : null}
          <AppText variant="label" color={done ? colors.textHi : colors.textLo} style={styles.center}>
            {done ? t('clone.ready') : t('clone.copying')}
          </AppText>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.84), alignItems: 'center', justifyContent: 'center', padding: space.lg },
  sheet: {
    width: '100%', maxWidth: 360, padding: space.lg, gap: space.md, alignItems: 'center',
    borderRadius: radius.xl, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line,
  },
  mark: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, textAlign: 'center' },
  center: { textAlign: 'center' },
});
