import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { AppText, colors, space, radius } from '../../lib/theme';

// The create menu behind the Feed FAB.
//
// Stage 5A reframed this around WHEN an experience is happening rather than what medium
// it's in: the top three entries open the composer pre-set to an experience type (Live
// Now is the one the app can verify), replacing the old generic Photo/Video pair. The
// place-scoped ones (Review/Question) still route through Search to pick a place first;
// Place opens the suggest-a-missing-place form; Event → OrganizerHub. The parent owns routing via onSelect.
const OPTIONS = [
  { key: 'live', icon: 'live', accent: colors.live },
  { key: 'on_the_way', icon: 'directions' },
  { key: 'memory', icon: 'image' },
  { key: 'review', icon: 'star' },
  { key: 'event', icon: 'ticket' },
  { key: 'place', icon: 'pin' },
  { key: 'question', icon: 'comment' },
];

export function CreateMenuSheet({ visible, onClose, onSelect }) {
  const { t } = useLocale();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('feed.create')} avoidKeyboard={false}>
      <View style={styles.grid}>
        {OPTIONS.map((o) => (
          <Pressable accessibilityRole="button"
            key={o.key}
            style={styles.tile}
            onPress={() => { onClose?.(); onSelect?.(o.key); }}
          >
            <View style={styles.iconCircle}><Icon name={o.icon} size={22} color={o.accent ?? colors.accent} /></View>
            <AppText variant="bodySemi" color={colors.textHi}>{t(`feed.c_${o.key}`)}</AppText>
            <AppText variant="caption" color={colors.textMute}>{t(`feed.c_${o.key}_h`)}</AppText>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { width: '47%', flexGrow: 1, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, paddingVertical: space.base, paddingHorizontal: space.base, gap: 4 },
  iconCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.bgElevated2, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
});
