import React from 'react';
import { intlLocale } from '../../lib/i18n/intl';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { categoryLabel } from '../../lib/categories';
import { imageVariant } from '../../lib/images/variants';

// Marker styling for the three experience layers.
//
// LIVE is GREEN here, not red. Purday already established that language — LiveDot on the
// outing hero, the LIVE NOW badge, the verified-live pill are all `success` green — and a
// red dot on the map alone would mean the same state wore two different colours depending
// on which screen you were looking at. Consistency inside the app beats matching the
// broadcast convention. (One-line change if that call should go the other way.)
export const EXPERIENCE_STYLE = {
  live_outing:     { color: colors.success, label: 'LIVE NOW',  glyph: '●' },
  live_spot:       { color: colors.accent,  label: 'BUSY NOW',  glyph: '●' },
  upcoming_outing: { color: colors.accent2, label: 'UPCOMING',  glyph: '○' },
};

export function experienceStyle(kind) {
  return EXPERIENCE_STYLE[kind] ?? EXPERIENCE_STYLE.upcoming_outing;
}

function whenText(startsAt) {
  if (!startsAt) return null;
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days < 7) return d.toLocaleDateString(intlLocale(), { weekday: 'long' });
  return d.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' });
}

// The preview raised by tapping an experience marker.
//
// What it deliberately does NOT show: who is there. A live_spot reports how many people
// are posting from a place, never which people — the marker is about the place being
// alive, not about tracking anyone to it. Participant counts on an outing are the same
// idea: "14 explorers", never the roster.
export function ExperienceMarkerCard({ item, onOpen }) {
  if (!item) return null;
  const st = experienceStyle(item.kind);
  const when = whenText(item.startsAt);

  const meta = [
    item.placeName,
    when,
    item.kind === 'live_spot' && item.liveCount
      ? `${item.liveCount} ${item.liveCount === 1 ? 'person' : 'people'} here now`
      : null,
    item.kind !== 'live_spot' && item.participantCount
      ? `${item.participantCount} ${item.participantCount === 1 ? 'explorer' : 'explorers'}`
      : null,
    item.category ? categoryLabel(item.category) : null,
  ].filter(Boolean).join('  ·  ');

  return (
    <Pressable
      style={styles.card}
      onPress={() => onOpen?.(item)}
      accessibilityRole="button"
      accessibilityLabel={`${st.label}. ${item.title}. ${meta}`}
    >
      {item.coverUrl ? (
        <Image source={{ uri: imageVariant(item.coverUrl, 'card') }} style={styles.img} />
      ) : (
        <View style={[styles.img, { backgroundColor: st.color }]} />
      )}
      <View style={styles.body}>
        <View style={styles.badgeRow}>
          <View style={[styles.dot, { backgroundColor: st.color }]} />
          <AppText variant="caption" color={st.color}>{st.label}</AppText>
        </View>
        <AppText variant="bodySemi" numberOfLines={1}>{item.title}</AppText>
        {meta ? (
          <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{meta}</AppText>
        ) : null}
        {item.hostName ? (
          <AppText variant="caption" color={colors.textMute} numberOfLines={1}>by {item.hostName}</AppText>
        ) : null}
      </View>
      <Icon name="forward" size={18} color={colors.textMute} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: space.base, right: space.base, bottom: space.base, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.sm, paddingEnd: space.md },
  img: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.bgBase },
  body: { flex: 1, gap: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
