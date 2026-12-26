import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchProgramme } from '../../lib/events/eventsRepository';
import { happening } from '../../lib/events/happening';
import { EMPTY, filterExcursions, isExcursion } from '../../lib/events/excursions';
import { AppText, colors, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { useDrops } from '../../lib/discovery/hooks/useDrops';
import { InlineDrop } from '../discovery/InlineDrop';
import { EventRow } from '../events/EventRow';

export const useProgramme = (market) => useQuery({ queryKey: ['comingUp', market], queryFn: () => fetchProgramme(market), enabled: !!market, staleTime: 5 * 60e3 });

function Head({ title, sub, all, onAll }) {
  return (
    <View style={styles.head}>
      <View style={{ flex: 1 }}><AppText variant="title" accessibilityRole="header">{title}</AppText>{sub ? <AppText variant="meta" color={colors.textLo}>{sub}</AppText> : null}</View>
      {onAll ? <Pressable onPress={onAll} accessibilityRole="button" style={styles.all}><AppText variant="label" color={colors.accent2}>{all}</AppText></Pressable> : null}
    </View>
  );
}

// The Feed's top: Exclusives still open, what is on now, this week, outings to join, new ones.
export function Happening({ market, navigation, taste }) {
  const { t } = useLocale(); const { data } = useProgramme(market); const { drops } = useDrops(market);
  const [now, setNow] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60e3); return () => clearInterval(id); }, []);
  const parts = useMemo(() => happening(data, { now, home: market === 'ZW' ? 'Harare' : 'Algiers', taste }), [data, now, market, taste]);
  const trips = useMemo(() => filterExcursions(data ?? [], EMPTY, now).length, [data, now]);
  const HEAD = { now: [t('dp.now')], week: [t('feed.thisWeek'), null, t('feed.all'), () => navigation.navigate('DailyPulse')], trips: [t('exc.teaser'), t('exc.teaserB'), t('exc.seeAll', { n: trips }), () => navigation.navigate('Excursions')], added: [t('ev.justAdded')] };
  return (
    <View style={styles.wrap}>
      {drops.length ? <View style={styles.part}><Head title={t('ev.exclusives')} sub={t('ev.exclusivesB')} /><InlineDrop market={market} /></View> : null}
      {parts.map((p) => <View key={p.key} style={styles.part}><Head title={HEAD[p.key][0]} sub={HEAD[p.key][1]} all={HEAD[p.key][2]} onAll={HEAD[p.key][3]} />{p.items.map((e) => <EventRow key={e.id} event={e} now={now} onPress={() => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} />)}</View>)}
    </View>
  );
}

// Outings tab: the next organised outings, and the way to all of them.
export function ExcursionsAhead({ market, navigation, limit = 4, style }) {
  const { t } = useLocale(); const { data } = useProgramme(market); const rows = useMemo(() => filterExcursions(data ?? [], { ...EMPTY, open: true }, Date.now()).filter((e) => Date.parse(e.startTime) > Date.now()), [data]);
  if (!rows.length) return null;
  return <View style={[styles.part, style]}><Head title={t('exc.teaser')} sub={t('exc.teaserB')} all={t('exc.seeAll', { n: filterExcursions(data, EMPTY).length })} onAll={() => navigation.navigate('Excursions')} />{rows.slice(0, limit).map((e) => <EventRow key={e.id} event={e} onPress={() => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} />)}</View>;
}
export { isExcursion };
const styles = StyleSheet.create({ wrap: { paddingHorizontal: space.base }, part: { marginBottom: space.xl }, head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.base, marginBottom: space.xs }, all: { minHeight: 44, justifyContent: 'center' } });
