import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from './Icon';

// The one header for a pushed screen: back, title, and at most one action. Titles sit at
// the reading edge, not centred, so long French and Arabic titles never collide with it.
export function ScreenHeader({ title, onBack, action }) {
  const { t } = useLocale();
  const { gutter } = useLayout();
  return (
    <View style={[styles.bar, { paddingHorizontal: gutter }]}>
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Icon name="back" size={22} color={colors.textHi} />
        </Pressable>
      ) : null}
      <AppText variant="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</AppText>
      {action ?? null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 56, paddingVertical: space.sm },
  back: { width: 44, height: 44, marginStart: -11, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  title: { flex: 1 },
});
