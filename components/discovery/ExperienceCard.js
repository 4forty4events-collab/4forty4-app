import React from 'react';
import { View, Image, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS, categoryInk } from '../../lib/categories';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { unit } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';

// The canonical discovery card (dark). Renders any FeedItem (venue or event) and
// adds the discovery-era signals: distance (from PostGIS) and rating (from Google).
// Two layouts from one component: full-width in a vertical list, or a fixed-width
// tile inside a horizontal Shelf (pass `width`). Presentation only.
const MARKET_UTC_OFFSET_HOURS = { DZ: 1, ZW: 2 };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const INTL_LOCALE = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };
export function formatEventDate(iso, market, language = 'en') {
  const offset = MARKET_UTC_OFFSET_HOURS[market] ?? 0;
  const d = new Date(new Date(iso).getTime() + offset * 3600 * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  let day;
  try { day = new Intl.DateTimeFormat(INTL_LOCALE[language] ?? 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d); }
  catch { day = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; }
  return `${day} · ${hh}:${mm}`;
}

function formatDistance(m) {
  if (m == null) return null;
  if (m < 1000) return `${Math.round(m)} ${unit('m')}`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} ${unit('km')}`;
}

// Walkable distances read as time ("🚶 5 min", ~4.8 km/h) — friendlier than metres for the
// "how far is this really" question; beyond a ~20-min walk we fall back to raw distance.
function proximityLabel(m) {
  if (m == null) return null;
  const min = Math.round(m / 80);
  if (min <= 20) return `🚶 ${Math.max(min, 1)} ${unit('min')}`;
  return formatDistance(m);
}

// Real price wins over the free tag wins over a note. Free is price=null + 'free'.
function priceLine(item, tr = (k) => ({ 'ui.free': 'Free', 'ui.pp': '/pp' }[k])) {
  if (item.kind === 'event') {
    if (item.price != null) return `${item.price} ${item.currency ?? ''}`.trim();
    if (item.tags?.includes('free')) return tr('ui.free');
    if (item.priceNote) return item.priceNote;
    return null;
  }
  if (item.pricePerPerson != null) {
    const cur = item.currency ?? (item.market === 'ZW' ? 'USD' : 'DZD');
    return `${item.priceEstimated ? '≈ ' : ''}${item.pricePerPerson} ${cur}${tr('ui.pp')}`;
  }
  return null;
}

function ImageBlock({ item, height }) {
  const uri = item.imageUrl || item.imageUrls?.[0];
  const color = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  return <CoverImage uri={uri} style={[styles.image, { height }]} fallbackColor={color} label={item.category ?? 'other'} />;
}

export function ExperienceCard({ item, onPress, width, imageHeight, onAddToTrip, badge, saved, onToggleSave, highlighted, onHover }) {
  const { t: tr, language } = useLocale();
  const isEvent = item.kind === 'event';
  const accent = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  const imgH = imageHeight ?? (width ? 120 : 170);
  const price = priceLine(item, tr);
  const distance = proximityLabel(item.distanceM);
  const subtitle = isEvent
    ? (item.venueName ? tr('ui.atPlace', { place: item.venueName }) : null)
    : [item.city, item.address].filter(Boolean).join(' · ') || null;

  const card = (
    <Pressable
      style={({ pressed }) => [styles.card, width ? { width } : styles.cardFull, highlighted && styles.cardHighlighted, pressed && { opacity: 0.85 }]}
      onPress={onPress}
      accessibilityRole="button"
      onHoverIn={onHover ? () => onHover(item) : undefined}
      onHoverOut={onHover ? () => onHover(null) : undefined}
      onFocus={onHover ? () => onHover(item) : undefined}
      onBlur={onHover ? () => onHover(null) : undefined}
    >
      <View style={[styles.imageArea, { height: imgH }]}>
        <ImageBlock item={item} height={imgH} />
        {isEvent && item.startTime && (
          <View style={styles.dateBadge}>
            <AppText variant="caption" color={colors.textHi} numberOfLines={1}>{formatEventDate(item.startTime, item.market, language)}</AppText>
          </View>
        )}
        {distance && (
          <View style={styles.distanceBadge}>
            <AppText variant="caption" color={colors.textHi}>{distance}</AppText>
          </View>
        )}
        <View style={[styles.kindPill, onToggleSave && styles.kindPillShift]}>
          <AppText variant="caption" color={colors.textHi}>{isEvent ? tr('place.kindEvent') : tr('place.kindPlace')}</AppText>
        </View>
        {badge && !onAddToTrip && (
          <View style={styles.newBadge}><AppText variant="caption" color={colors.onAccent}>{badge}</AppText></View>
        )}
        {onAddToTrip && (
          <Pressable style={styles.addTripBtn} onPress={() => onAddToTrip(item)} hitSlop={8}>
            <AppText variant="caption" color={colors.onAccent}>{tr('ui.outingBtn')}</AppText>
          </Pressable>
        )}
      </View>

      <View style={styles.cardBody}>
        <AppText variant="bodySemi" numberOfLines={1}>{item.title}</AppText>
        {subtitle && <AppText variant="label" color={colors.textLo} numberOfLines={1} style={styles.subtitle}>{subtitle}</AppText>}

        <View style={styles.metaRow}>
          {item.category && (
            <View style={[styles.smallChip, { borderColor: accent }]}>
              <AppText variant="caption" color={categoryInk(item.category)}>{tr(`now.c_${item.category}`)}</AppText>
            </View>
          )}
          {item.rating != null && (
            <View style={styles.rating}>
              <Icon name="star" size={13} fill color={colors.star} strokeWidth={1.3} />
              <AppText variant="num" color={colors.textHi} style={styles.ratingNum}>{Number(item.rating).toFixed(1)}</AppText>
              {item.reviewCount ? <AppText variant="caption" color={colors.textLo}>{` (${item.reviewCount})`}</AppText> : null}
            </View>
          )}
        </View>

        {price && <AppText variant="num" color={colors.accent} style={styles.priceLine}>{price}</AppText>}
      </View>
    </Pressable>
  );
  if (!onToggleSave) return card;
  return (
    <View style={width ? { width } : null}>
      {card}
      <Pressable
        accessibilityRole="button"
        aria-pressed={!!saved}
        accessibilityState={{ selected: !!saved }}
        accessibilityLabel={`${saved ? tr('ui.saved') : tr('ui.save')}: ${item.title}`}
        onPress={() => onToggleSave(item, !saved)}
        hitSlop={6}
        style={({ hovered, pressed }) => [styles.saveBtn, !width && styles.saveBtnFull, (hovered || pressed) && styles.saveBtnOn]}
      >
        <Icon name="bookmark" size={17} fill={!!saved} color={saved ? colors.accent : colors.textHi} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  cardFull: { marginHorizontal: space.base, marginBottom: space.base },
  imageArea: { position: 'relative', backgroundColor: colors.bgElevated2 },
  image: { width: '100%' },
  imagePlaceholder: { justifyContent: 'center', alignItems: 'center' },
  dateBadge: { position: 'absolute', bottom: 8, start: 8, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 8, maxWidth: '80%' },
  distanceBadge: { position: 'absolute', bottom: 8, end: 8, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  addTripBtn: { position: 'absolute', top: 8, start: 8, backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 5, paddingHorizontal: 10 },
  newBadge: { position: 'absolute', top: 8, start: 8, backgroundColor: colors.accent2, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  kindPillShift: { end: 52 },
  cardHighlighted: { borderColor: colors.accent },
  saveBtn: { position: 'absolute', top: 6, end: 6, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder },
  // A full-width card has its own side margin; the button belongs on the card.
  saveBtnFull: { end: 6 + space.base },
  saveBtnOn: { backgroundColor: colors.bgElevated2 },
  kindPill: { position: 'absolute', top: 8, end: 8, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  cardBody: { padding: space.md },
  subtitle: { marginTop: 2, marginBottom: space.sm },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  smallChip: { borderWidth: 1, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  star: { fontSize: 13 },
  ratingNum: { fontSize: 13 },
  priceLine: { fontSize: 14, marginTop: space.sm },
});
