import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, ScrollView, StyleSheet } from 'react-native';
import { InlineDrop } from './InlineDrop';
import { useDailyPulse } from '../../lib/discovery/hooks/useDailyPulse';
import { useDrops } from '../../lib/discovery/hooks/useDrops';
import { eventBucket, eventDateParts, eventDays } from '../../lib/events/status';
import { intlLocale } from '../../lib/i18n/intl';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { EventLead, EventRow } from '../events/EventRow';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Spinner } from '../ui/Spinner';

// The home of events: a programme, set by day. What is running comes first, then the days
// ahead. Exclusives (a limited claim made inside Purday) have their own section and filter,
// because they are claimed here, while an event is only announced here.
const MEASURE = 1080;
const FILTERS = [
  { key: 'all', label: 'ev.fAll', match: () => true },
  { key: 'today', label: 'ev.fToday', match: (e, b) => b === 'now' || b === 'today' },
  { key: 'week', label: 'ev.fWeek', match: (e, b) => b !== 'later' },
  // A trip is somewhere you travel to; an exhibition open for four days isn't one.
  { key: 'trips', label: 'ev.fTrips', match: (e) => !!e.destination || e.rawCategory === 'tourism' || (eventDays(e) >= 2 && e.rawCategory === 'outdoor') },
  { key: 'music', label: 'ev.fMusic', match: (e) => ['music_event', 'nightlife', 'festival'].includes(e.rawCategory) },
  { key: 'culture', label: 'ev.fCulture', match: (e) => ['culture', 'cinema', 'festival'].includes(e.rawCategory) },
  { key: 'sport', label: 'ev.fSport', match: (e) => e.rawCategory === 'sports' },
];

// The rest appear only when something is in them: a filter never leads to an empty page.
const ALWAYS = ['all', 'today', 'week'];

export function DailyPulse({ market, onPressEvent, onExplore, onPlan, onOrganisers }) {
  const { t, language } = useLocale();
  const { isDesktop, gutter } = useLayout();
  const { events, loading, error, reload } = useDailyPulse(market);
  const { drops } = useDrops(market);
  const [filter, setFilter] = useState('all');
  // Statuses are about this minute, so re-read the clock while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30e3); return () => clearInterval(id); }, []);

  const hasDrops = drops.length > 0;
  const onlyDrops = filter === 'exclusive';
  const { lead, rows } = useMemo(() => {
    const match = FILTERS.find((f) => f.key === filter)?.match ?? (() => false);
    const shown = events.map((e) => ({ e, b: eventBucket(e, now) })).filter(({ e, b }) => b && match(e, b));
    // The lead is an editor's pick, else whatever is on now, else the soonest.
    const can = shown.filter(({ e }) => !['cancelled', 'postponed'].includes(e.status));
    const top = filter === 'all' ? (can.find(({ e }) => e.isFeatured) ?? can.find(({ b }) => b === 'now') ?? can[0])?.e ?? null : null;
    const rest = shown.filter(({ e }) => e !== top);
    const out = [];
    const on = rest.filter(({ b }) => b === 'now');
    if (on.length) out.push({ id: 'now', heading: t('ev.onNow') }, ...on.map(({ e }) => e));
    let last = null;
    for (const { e } of rest.filter(({ b }) => b !== 'now')) {
      const p = eventDateParts(e.startTime, e.market, intlLocale(language));
      if (p.key !== last) { out.push({ id: `day-${p.key}`, heading: p.long }); last = p.key; }
      out.push(e);
    }
    return { lead: top, rows: out };
  }, [events, filter, now, language, t]);

  const nothing = !loading && !lead && rows.length === 0 && !onlyDrops;
  const filtered = nothing && events.length > 0;
  const emptyKey = error ? 'err' : 'empty';

  return (
    <FlatList
      style={styles.screen}
      data={onlyDrops ? [] : rows}
      keyExtractor={(e) => e.id}
      renderItem={({ item }) => (item.heading
        ? <AppText variant="heading" accessibilityRole="header" style={styles.day}>{item.heading}</AppText>
        : <EventRow event={item} onPress={onPressEvent} now={now} />)}
      ListHeaderComponent={(
        <View>
          <AppText variant="display" accessibilityRole="header" style={styles.title}>{t('ev.title', { city: t(market === 'ZW' ? 'pp.cityZW' : 'pp.cityDZ') })}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.intro}>{t('ev.lead')}</AppText>
          {events.length || hasDrops ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={[styles.filters, { paddingHorizontal: gutter }]}>
              {[...FILTERS.filter((f) => ALWAYS.includes(f.key) || f.key === filter || events.some((e) => { const b = eventBucket(e, now); return b && f.match(e, b); })), ...(hasDrops ? [{ key: 'exclusive', label: 'ev.fExclusive' }] : [])].map((f) => (
                <Chip key={f.key} label={t(f.label)} selected={filter === f.key} onPress={() => setFilter(f.key)} />
              ))}
            </ScrollView>
          ) : null}
          {lead ? <EventLead event={lead} onPress={onPressEvent} wide={isDesktop} now={now} /> : null}
          {hasDrops && (filter === 'all' || onlyDrops) ? (
            <View style={styles.exclusives}>
              <AppText variant="heading" accessibilityRole="header">{t('ev.exclusives')}</AppText>
              <AppText variant="body" color={colors.textLo} style={styles.exclusivesB}>{t('ev.exclusivesB')}</AppText>
              <InlineDrop market={market} />
            </View>
          ) : null}
        </View>
      )}
      ListEmptyComponent={loading ? <Spinner color={colors.accent} style={styles.loader} /> : nothing ? (
        <View style={styles.empty}>
          <AppText variant="title">{t(filtered ? 'ev.noneFilter' : `ev.${emptyKey}Title`)}</AppText>
          <AppText variant="body" color={colors.textLo}>{t(filtered ? 'ev.noneFilterB' : `ev.${emptyKey}Body`)}</AppText>
          <View style={styles.emptyActions}>
            <Button full={false} label={t(filtered ? 'ev.showAll' : error ? 'shop.retry' : 'ev.emptyAction')} onPress={filtered ? () => setFilter('all') : error ? reload : onExplore} />
          </View>
        </View>
      ) : null}
      ListFooterComponent={(
        <View>
        {onPlan && events.length ? <View style={styles.plan}>
          <AppText variant="heading">{t('ev.planT')}</AppText>
          <AppText variant="body" color={colors.textLo}>{t('ev.planB')}</AppText>
          <View style={styles.emptyActions}><Button full={false} variant="secondary" label={t('ev.planA')} onPress={onPlan} /></View>
        </View> : null}
        {onOrganisers && !loading ? <View style={styles.plan}>
          <AppText variant="heading">{t('ev.whoT')}</AppText>
          <AppText variant="body" color={colors.textLo}>{t('ev.whoB')}</AppText>
          <View style={styles.emptyActions}><Button full={false} variant="secondary" label={t('ev.whoA')} onPress={onOrganisers} /></View>
        </View> : null}
        </View>
      )}
      contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}
      initialNumToRender={8}
      windowSize={7}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgBase },
  list: { width: '100%', maxWidth: MEASURE, alignSelf: 'center', paddingBottom: space.huge * 2 },
  title: { marginTop: space.sm, marginBottom: space.xs },
  intro: { marginBottom: space.base, maxWidth: 620 },
  filters: { gap: space.sm, paddingBottom: space.lg },
  exclusives: { marginTop: space.base, marginBottom: space.base },
  exclusivesB: { marginTop: 2, marginBottom: space.base },
  day: { marginTop: space.xl, paddingBottom: space.sm, borderBottomWidth: 2, borderBottomColor: colors.textHi },
  loader: { marginTop: space.xxl },
  empty: { gap: space.sm, paddingVertical: space.xl, maxWidth: 480 },
  emptyActions: { flexDirection: 'row', marginTop: space.md },
  plan: { marginTop: space.xxl, gap: space.xs, maxWidth: 560 },
});
