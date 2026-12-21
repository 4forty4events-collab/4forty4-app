import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';
import { eventStatus } from '../../lib/events/status';
import { DateSlab } from '../events/EventRow';
import { EventStatus } from '../events/EventStatus';
import { AppText, colors, space, radius } from '../../lib/theme';
import { PressableScale } from '../motion';
import { SaveMark } from '../ui/SaveMark';
import { Icon } from '../ui/Icon';
import { unit } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';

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

// Walkable distances read as time (~4.8 km/h), which answers "how far is that really";
// beyond a 20-minute walk it's the distance.
function proximityLabel(m, tr) {
  if (m == null) return null;
  const min = Math.round(m / 80);
  if (min <= 20) return tr('now.walk', { n: Math.max(min, 1) });
  return formatDistance(m);
}

// Real price wins over the free tag wins over a note. Free is price=null + 'free'.
function priceLine(item, tr = (k) => ({ 'ui.free': 'Free', 'ui.pp': '/pp' }[k])) {
  if (item.kind === 'event') {
    if (item.price != null) return Number(item.price) === 0 ? tr('ui.free') : `${item.price} ${item.currency ?? ''}`.trim();
    if (item.tags?.includes('free')) return tr('ui.free');
    if (item.priceNote) return item.priceNote;
    return null;
  }
  // An estimate of zero is a missing price, not a free place.
  if (item.pricePerPerson != null && !(item.priceEstimated && Number(item.pricePerPerson) === 0)) {
    const cur = item.currency ?? (item.market === 'ZW' ? 'USD' : 'DZD');
    return `${item.priceEstimated ? '≈ ' : ''}${item.pricePerPerson} ${cur}${tr('ui.pp')}`;
  }
  return null;
}

function ImageBlock({ item, height, label }) {
  const uri = item.imageUrl || item.imageUrls?.[0];
  const color = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  return <CoverImage uri={uri} style={[styles.image, { height }]} fallbackColor={color} label={label} />;
}

// One card for a place or an event, used everywhere. The photo carries the card and the words
// sit on the page under it: no box, no pills. An event wears its date slab and its status.
export function ExperienceCard({ item, onPress, width, imageHeight, onAddToTrip, badge, saved, onToggleSave, highlighted, onHover }) {
  const { t: tr } = useLocale();
  const isEvent = item.kind === 'event';
  const imgH = imageHeight ?? (width ? 150 : 210);
  const price = priceLine(item, tr);
  const distance = proximityLabel(item.distanceM, tr);
  const status = isEvent ? eventStatus(item) : null;
  const where = isEvent ? item.venueName : (item.city || item.address || null);
  const kind = item.category ? tr(`now.c_${item.category}`) : tr(isEvent ? 'place.kindEvent' : 'place.kindPlace');

  const card = (
    <PressableScale
      scaleTo={0.98}
      style={width ? { width } : styles.cardFull}
      onPress={onPress}
      accessibilityRole="button"
      onHoverIn={onHover ? () => onHover(item) : undefined}
      onHoverOut={onHover ? () => onHover(null) : undefined}
      onFocus={onHover ? () => onHover(item) : undefined}
      onBlur={onHover ? () => onHover(null) : undefined}
    >
      <View style={[styles.imageArea, { height: imgH }, highlighted && styles.highlighted]}>
        <ImageBlock item={item} height={imgH} label={kind} />
        {isEvent && item.startTime ? <DateSlab iso={item.startTime} market={item.market} hot={status?.id === 'live' || status?.id === 'soon'} style={styles.slab} /> : null}
        {badge && !onAddToTrip ? <View style={styles.badge}><AppText variant="caption" color={colors.onMark}>{badge}</AppText></View> : null}
      </View>
      <View style={styles.words}>
        {status ? <EventStatus status={status} style={styles.status} /> : null}
        <AppText variant="heading" numberOfLines={2}>{item.title}</AppText>
        <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{[kind, where].filter(Boolean).join(' · ')}</AppText>
        {item.rating != null || distance || price ? (
          <View style={styles.facts}>
            {item.rating != null ? (
              <View style={styles.rating}>
                <Icon name="star" size={13} fill color={colors.star} strokeWidth={1.3} />
                <AppText variant="label">{Number(item.rating).toFixed(1)}</AppText>
                {item.reviewCount ? <AppText variant="meta" color={colors.textMute}>{`(${item.reviewCount})`}</AppText> : null}
              </View>
            ) : null}
            {distance ? <AppText variant="label" color={colors.accent}>{distance}</AppText> : null}
            {price ? <AppText variant="label">{price}</AppText> : null}
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
  if (!onToggleSave && !onAddToTrip) return card;
  // Save and Add sit beside the card's own button, never inside it, so each is one control.
  return (
    <View style={width ? { width } : null}>
      {card}
      {onAddToTrip ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr('ui.outingBtn')}: ${item.title}`} style={[styles.addTrip, { top: imgH - 40 }, !width && { start: space.sm + space.base }]} onPress={() => onAddToTrip(item)} hitSlop={6}>
          <AppText variant="caption" color={colors.onPhoto}>{tr('ui.outingBtn')}</AppText>
        </Pressable>
      ) : null}
      {onToggleSave ? (
        <Pressable
          onPress={() => onToggleSave(item, !saved)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${saved ? tr('ui.saved') : tr('ui.save')}: ${item.title}`}
          aria-pressed={!!saved}
          style={({ pressed }) => [styles.saveBtn, !width && styles.saveBtnFull, saved && styles.saveBtnOn, pressed && { opacity: 0.8 }]}
        >
          <SaveMark saved={!!saved} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cardFull: { marginHorizontal: space.base, marginBottom: space.xl },
  imageArea: { backgroundColor: colors.bgElevated2, borderRadius: radius.sm, overflow: 'hidden' },
  highlighted: { outlineWidth: 3, outlineStyle: 'solid', outlineColor: colors.accent },
  image: { width: '100%' },
  slab: { position: 'absolute', top: 0, start: 0, borderRadius: 0 },
  badge: { position: 'absolute', bottom: 0, start: 0, backgroundColor: colors.mark, paddingVertical: 4, paddingHorizontal: space.sm },
  addTrip: { position: 'absolute', start: space.sm, minHeight: 32, justifyContent: 'center', backgroundColor: colors.glass, borderRadius: radius.sm, paddingHorizontal: 10 },
  words: { paddingTop: 10, gap: 2 },
  status: { marginBottom: 4 },
  facts: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 2, marginTop: 2 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  saveBtn: { position: 'absolute', top: 6, end: 6, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass },
  // A full-width card has its own side margin; the button belongs on the photo.
  saveBtnFull: { end: 6 + space.base },
  saveBtnOn: { backgroundColor: colors.shade },
});

