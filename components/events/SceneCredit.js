import React from 'react';
import { Linking, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { sceneFor } from '../../lib/events/scenes';

// Under the photo of a town: that it is the place and not the event, and its page on Wikimedia Commons
// (author and licence, as the licence asks).
export function SceneCredit({ event }) {
  const { t } = useLocale(); const s = sceneFor(event); if (!s) return null;
  return <Pressable onPress={() => Linking.openURL(s.page)} accessibilityRole="link" style={styles.row}><AppText variant="meta" color={colors.textLo}>{t('ev.sceneNote', { title: s.title, a: s.author, l: s.licence })}</AppText></Pressable>;
}
const styles = StyleSheet.create({ row: { minHeight: 44, justifyContent: 'center', paddingVertical: space.sm, paddingHorizontal: space.base, backgroundColor: colors.bgBase } });
