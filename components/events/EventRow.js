import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { dateUnsure, eventStatus, isJustAdded, eventDateParts, eventDays, eventWhen, eventWhere, isRunning } from '../../lib/events/status';
import { formatMoney } from '../../lib/money';
import { intlLocale } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';
import { CoverImage } from '../ui/CoverImage';
import { EventStatus } from './EventStatus';

// The date slab: how you tell an event from a place anywhere in Purday, before reading.
// A tear-off calendar leaf, lime while the event is running or about to start.
export function DateSlab({ iso, market, hot, size = 'md', style }) {
  const { language } = useLocale();
  const p = eventDateParts(iso, market, intlLocale(language));
  const fg = hot ? colors.onMark : '#FFFFFF';
  return (
    <View style={[styles.slab, size === 'lg' && styles.slabLg, { backgroundColor: hot ? colors.mark : colors.forest }, style]}>
      <AppText variant="caption" color={fg} numberOfLines={1}>{p.weekday}</AppText>
      <AppText variant="display" color={fg} style={size === 'lg' ? styles.dayLg : styles.day}>{p.day}</AppText>
      <AppText variant="caption" color={fg} numberOfLines={1}>{p.month}</AppText>
    </View>
  );
}

export const isHot = (s) => isRunning(s) || s?.id === 'soon';

export function eventPrice(ev, t) {
  if (ev.price != null) return Number(ev.price) === 0 ? t('ui.free') : ev.fromPrice ? t('exc.from', { p: formatMoney(ev.price, ev.currency) }) : formatMoney(ev.price, ev.currency);
  return ev.tags?.includes('free') ? t('ui.free') : null;
}

// One line of the programme: when, what, where. The photo is the least important part.
export function EventRow({ event, onPress, now }) {
  const { t, language } = useLocale();
  const status = eventStatus(event, now);
  const p = event.startTime ? eventDateParts(event.startTime, event.market, intlLocale(language)) : null;
  const facts = [eventDays(event) >= 2 ? eventWhen(event, intlLocale(language)) : event.startTimeKnown === false ? null : p?.time, eventWhere(event, t), eventPrice(event, t)].filter(Boolean).join('  ·  ');
  return (
    <Pressable onPress={() => onPress?.(event)} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.rowOn]}>
      {event.startTime ? <DateSlab iso={event.startTime} market={event.market} hot={isHot(status)} /> : null}
      <View style={styles.main}>
        <View style={styles.badges}>
          <EventStatus status={status} />
          {isJustAdded(event, now) ? <EventStatus status={{ id: 'justAdded' }} /> : null}
        </View>
        <AppText variant="heading" numberOfLines={2}>{event.title}</AppText>
        {facts ? <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{facts}</AppText> : null}
        {event.organiserName ? <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{t('exc.by', { name: event.organiserName })}</AppText> : null}
        {dateUnsure(event) ? <AppText variant="meta" color={colors.textHi}>{t('ev.checkDate')}</AppText> : null}
      </View>
      {event.imageUrl ? <CoverImage uri={event.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[event.category] ?? CATEGORY_COLORS.other} /> : null}
    </Pressable>
  );
}

// The lead event: the poster whole, with the facts set beside or under it, not on top.
export function EventLead({ event, onPress, wide, now }) {
  const { t, language } = useLocale();
  const status = eventStatus(event, now);
  const price = eventPrice(event, t);
  return (
    <Pressable onPress={() => onPress?.(event)} accessibilityRole="button" style={[styles.lead, wide && styles.leadWide, !event.imageUrl && styles.leadPlain]}>
      {/* No poster: the date leaf stands on its own, not on an empty block of colour. */}
      {!event.imageUrl ? <DateSlab iso={event.startTime} market={event.market} hot={isHot(status)} size="lg" /> : (
      <View style={wide ? styles.leadImgWide : null}>
        <CoverImage uri={event.imageUrl} style={[styles.leadImg, wide && { height: 380 }]} fallbackColor={CATEGORY_COLORS[event.category] ?? CATEGORY_COLORS.other} />
        <DateSlab iso={event.startTime} market={event.market} hot={isHot(status)} size="lg" style={styles.leadSlab} />
      </View>
      )}
      <View style={[styles.leadText, (wide || !event.imageUrl) && styles.leadTextWide]}>
        <View style={styles.badges}>
          <EventStatus status={status} />
          {isJustAdded(event, now) ? <EventStatus status={{ id: 'justAdded' }} /> : null}
        </View>
        <AppText variant="display" numberOfLines={3}>{event.title}</AppText>
        <AppText variant="bodyLg" color={colors.textLo}>{[eventWhen(event, intlLocale(language)), eventWhere(event, t), price].filter(Boolean).join('\n')}</AppText>
        {dateUnsure(event) ? <AppText variant="body" color={colors.textHi}>{t('ev.checkDate')}</AppText> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slab: { width: 58, height: 76, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  slabLg: { width: 82, height: 104 },
  day: { fontSize: 25, lineHeight: 31 },
  dayLg: { fontSize: 38, lineHeight: 46 },
  row: { flexDirection: 'row', gap: space.base, paddingVertical: space.base, borderBottomWidth: 1, borderBottomColor: colors.line },
  rowOn: { backgroundColor: colors.bgElevated2 },
  main: { flex: 1, minWidth: 0, gap: 4 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 2 },
  thumb: { width: 76, height: 76, borderRadius: radius.sm },
  lead: { marginBottom: space.xl },
  leadWide: { flexDirection: 'row', gap: space.xxl, alignItems: 'center' },
  leadPlain: { flexDirection: 'row', alignItems: 'flex-start', gap: space.base, paddingVertical: space.base, borderTopWidth: 2, borderTopColor: colors.textHi },
  leadImgWide: { flex: 1.35 },
  leadImg: { width: '100%', height: 260, borderRadius: radius.sm },
  leadSlab: { position: 'absolute', bottom: -18, start: space.base },
  leadText: { gap: space.sm, paddingTop: space.xxl },
  leadTextWide: { flex: 1, paddingTop: 0 },
});
