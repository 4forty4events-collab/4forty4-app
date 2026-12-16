// Says, in one line, why results are tuned and lets the person switch it off — every
// personalised surface shows this, so ranking is never silent.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { useTaste } from '../../lib/taste/useTaste';
import { catText } from '../moment/RouteTimeline';

export function tasteCats(taste, t, language) {
  // Plural, sentence-case names ("cafés", "lieux culturels", "المقاهي") read naturally
  // mid-sentence; a category without one falls back to its label.
  const names = (taste?.top ?? []).map((c) => {
    const pl = t(`taste.pl_${c}`);
    if (pl && pl !== `taste.pl_${c}`) return pl;
    const n = catText(c, t);
    return language === 'ar' ? n : n.toLocaleLowerCase(language);
  });
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')}${t('taste.and')}${names[names.length - 1]}`;
}

export function TasteNote({ style }) {
  const { t, language } = useLocale();
  const { profile, enabled, setEnabled } = useTaste();
  if (!profile) return null; // not enough history: nothing to explain, nothing to switch
  const text = enabled ? t(`taste.why_${profile.why}`, { cats: tasteCats(profile, t, language) }) : t('taste.offNote');
  return (
    <View style={[styles.row, style]}>
      <Icon name="spark" size={14} color={enabled ? colors.accent2 : colors.textMute} fill={enabled} />
      <AppText variant="label" color={colors.textLo} style={styles.text}>{text}</AppText>
      <Pressable onPress={() => setEnabled(!enabled)} accessibilityRole="button" hitSlop={8} style={styles.btn}>
        <AppText variant="label" color={colors.accent}>{enabled ? t('taste.showAll') : t('taste.tuneOn')}</AppText>
      </Pressable>
    </View>
  );
}

export function ForYouTag() {
  const { t } = useLocale();
  return (
    <View style={styles.tag} accessibilityLabel={t('taste.tagA11y')}>
      <Icon name="spark" size={10} color={colors.accent2} fill />
      <AppText variant="caption" color={colors.accent2}>{t('taste.forYou')}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  text: { flexShrink: 1 },
  btn: { minHeight: 24, justifyContent: 'center' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill ?? 999, borderWidth: 1, borderColor: colors.accent2 },
});
