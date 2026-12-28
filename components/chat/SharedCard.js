import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, colors, radius, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';

// A shared place/event renders as a tappable card. If the listing has since been removed
// (the link is cleared server-side) or hasn't loaded, nothing is drawn rather than a
// placeholder pretending to be a place.
export function SharedCard({ m, cards, navigation }) {
  const { t } = useLocale();
  const key = m.venueId ? `venue:${m.venueId}` : m.eventId ? `event:${m.eventId}` : null;
  const card = key ? cards?.get(key) : null;
  if (!card) return null;
  return (
    <Pressable onPress={() => navigation.navigate('ListingDetail', { kind: card.kind, id: card.id })} accessibilityRole="link" accessibilityLabel={t('dm.openShared', { title: card.title })}
      style={({ pressed, hovered }) => [styles.card, (pressed || hovered) && styles.cardOn]}>
      {/* No photo on file: a plain icon tile, never the title squeezed into 52px. */}
      {card.coverImageUrl
        ? <CoverImage uri={card.coverImageUrl} style={styles.cardImg} />
        : <View style={[styles.cardImg, styles.cardIcon]}><Icon name={card.kind === 'event' ? 'calendar' : 'pin'} size={20} color={colors.textLo} /></View>}
      <View style={styles.cardText}>
        <AppText variant="caption" color={colors.textMute}>{card.kind === 'event' ? t('dm.sharedEvent') : t('dm.sharedPlace')}</AppText>
        <AppText variant="bodySemi" color={colors.textHi} numberOfLines={2}>{card.title}</AppText>
        {card.sub ? <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{card.sub}</AppText> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: 8, marginBottom: 8, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, minWidth: 220 },
  cardOn: { borderColor: colors.accent },
  cardImg: { width: 52, height: 52, borderRadius: radius.sm },
  cardIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  cardText: { flex: 1, gap: 1 },
});
