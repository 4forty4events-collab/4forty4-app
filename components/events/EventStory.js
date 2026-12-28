// An event told as a picture first: what it looks like there, then its name, when and where. Used
// for the Feed and for organised outings. The date leaf keeps it readable as an event at a glance.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { intlLocale } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';
import { dateUnsure, eventStatus, eventWhen, eventWhere } from '../../lib/events/status';
import { eventKind } from '../../lib/events/identity';
import { turns } from '../../lib/events/scenes';
import { DateSlab, eventPrice, isHot } from './EventRow';
import { EventStatus } from './EventStatus';
import { EventVisual } from './EventVisual';

export function EventStory({ event, onPress, now, lead = false, wide = false, turn }) {
  const { t, language } = useLocale(); const status = eventStatus(event, now); const facts = [eventWhere(event, t), eventPrice(event, t)].filter(Boolean).join(' · ');
  const loud = status && !['upcoming', 'today'].includes(status.id);
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ pressed }) => [wide && styles.wide, pressed && { opacity: 0.9 }]}>
      <View style={wide ? { flex: 1.5 } : null}>
        <EventVisual event={event} size={lead ? 'l' : 'm'} turn={turn} style={[styles.pic, lead ? (wide ? styles.picWide : styles.picLead) : null]} />
        {event.startTime ? <DateSlab iso={event.startTime} market={event.market} hot={isHot(status)} size={lead ? 'lg' : 'md'} style={styles.slab} /> : null}
      </View>
      <View style={[styles.words, wide && { flex: 1, paddingTop: 0 }]}>
        <View style={styles.top}><AppText variant="label" color={colors.accent2}>{t(`ev.k_${eventKind(event)}`)}</AppText>{loud ? <EventStatus status={status} /> : null}</View>
        <AppText variant={lead ? 'title' : 'heading'} numberOfLines={lead ? 4 : 3}>{event.title}</AppText>
        <AppText variant="meta" color={colors.textHi}>{eventWhen(event, intlLocale(language))}</AppText>
        {facts ? <AppText variant="meta" color={colors.textLo} numberOfLines={2}>{facts}</AppText> : null}
        {event.organiserName ? <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{t('exc.by', { name: event.organiserName })}</AppText> : null}
        {dateUnsure(event) ? <AppText variant="meta" color={colors.textHi}>{t('ev.checkDate')}</AppText> : null}
      </View>
    </Pressable>
  );
}
// A set of events: the first one large when `lead`, the rest side by side where there is room.
export function EventStories({ events, onOpen, now, lead = false, max = 3, turn: given }) {
  const { isDesktop } = useLayout(); const turn = given ?? turns(events); const [first, ...rest] = lead ? events : [null, ...events]; const open = (e) => () => onOpen(e);
  return (
    <View style={{ gap: space.xl, paddingTop: space.sm }}>
      {first ? <EventStory event={first} lead wide={isDesktop} now={now} turn={turn.get(first.id)} onPress={open(first)} /> : null}
      {rest.length ? <View style={isDesktop ? styles.grid : { gap: space.xl }}>{rest.map((e) => <View key={e.id} style={isDesktop ? { width: `${Math.floor(1000 / max) / 10 - 2}%` } : null}><EventStory event={e} now={now} turn={turn.get(e.id)} onPress={open(e)} /></View>)}</View> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  pic: { width: '100%', height: 190, borderRadius: radius.sm }, picLead: { height: 270 }, picWide: { height: 340 }, slab: { position: 'absolute', top: space.md, start: space.md },
  words: { gap: 4, paddingTop: 10 }, top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 24 }, wide: { flexDirection: 'row', gap: space.xl, alignItems: 'center' }, grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2.5%', rowGap: space.xl },
});
