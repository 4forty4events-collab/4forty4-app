import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { InlineDrop } from './InlineDrop';
import { useDailyPulse } from '../../lib/discovery/hooks/useDailyPulse';
import { useDrops } from '../../lib/discovery/hooks/useDrops';
import { eventBucket, eventDateParts, eventDays, eventEnd, eventTown } from '../../lib/events/status';
import { isExcursion } from '../../lib/events/excursions';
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
const MEASURE = 1080; const ON = 6;
const FILTERS = [
  { key: 'all', label: 'ev.fAll', match: () => true },
  { key: 'today', label: 'ev.fToday', match: (e, b) => b === 'now' || b === 'today' },
  { key: 'week', label: 'ev.fWeek', match: (e, b) => b !== 'later' },
  // A trip is somewhere you travel to; an exhibition open for four days isn't one.
  { key: 'trips', label: 'ev.fTrips', match: isExcursion },
  { key: 'music', label: 'ev.fMusic', match: (e) => ['music_event', 'nightlife', 'festival'].includes(e.rawCategory) },
  { key: 'culture', label: 'ev.fCulture', match: (e) => ['culture', 'cinema', 'festival'].includes(e.rawCategory) },
  { key: 'sport', label: 'ev.fSport', match: (e) => e.rawCategory === 'sports' },
];

// The rest appear only when something is in them: a filter never leads to an empty page.
const ALWAYS = ['all', 'today', 'week'];

export function DailyPulse({ market, onPressEvent, onExplore, onPlan, onOrganisers, onTrips }) {
  const { t, language } = useLocale();
  const { isDesktop, gutter } = useLayout();
  const { events, loading, error, reload } = useDailyPulse(market);
  const { drops } = useDrops(market);
  const [filter, setFilter] = useState('all'); const [town, setTown] = useState(null); const [allOn, setAllOn] = useState(false);
  const home = market === 'ZW' ? 'Harare' : 'Algiers';
  // Statuses are about this minute, so re-read the clock while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30e3); return () => clearInterval(id); }, []);

  // Towns that have something, the home town first, then the busiest. One town: nothing to choose.
  const towns = useMemo(() => {
    const n = {}; for (const e of events) { const c = eventTown(e); if (c && eventBucket(e, now)) n[c] = (n[c] ?? 0) + 1; }
    return Object.keys(n).sort((a, b) => (b === home) - (a === home) || n[b] - n[a] || a.localeCompare(b)).slice(0, 14);
  }, [events, now, home]);
  const townName = (c) => (c === home ? t(market === 'ZW' ? 'pp.cityZW' : 'pp.cityDZ') : c);
  const hasDrops = drops.length > 0;
  const onlyDrops = filter === 'exclusive';
  const { lead, rows } = useMemo(() => {
    const match = FILTERS.find((f) => f.key === filter)?.match ?? (() => false);
    const shown = events.map((e) => ({ e, b: eventBucket(e, now) })).filter(({ e, b }) => b && match(e, b) && (!town || eventTown(e) === town));
    // The lead is an editor's pick, else whatever is on now, else the soonest.
    const can = shown.filter(({ e }) => !['cancelled', 'postponed'].includes(e.status));
    // Among those, something close to home and short beats a month-long exhibition far away.
    const best = [...can].sort((a, b) => (eventDays(a.e) > 10) - (eventDays(b.e) > 10) || (eventTown(b.e) === home) - (eventTown(a.e) === home));
    const top = filter === 'all' && !town ? (can.find(({ e }) => e.isFeatured) ?? best.find(({ b }) => b === 'now') ?? best[0])?.e ?? null : null;
    const rest = shown.filter(({ e }) => e !== top);
    const out = [];
    const on = rest.filter(({ b }) => b === 'now');
    // What ends soonest first, so long runs don't bury the days ahead.
    on.sort((a, b) => eventEnd(a.e) - eventEnd(b.e));
    if (on.length) out.push({ id: 'now', heading: t('ev.onNow') }, ...(allOn ? on : on.slice(0, ON)).map(({ e }) => e));
    if (!allOn && on.length > ON) out.push({ id: 'more', more: on.length - ON });
    let last = null;
    for (const { e } of rest.filter(({ b }) => b !== 'now')) {
      const p = eventDateParts(e.startTime, e.market, intlLocale(language));
      if (p.key !== last) { out.push({ id: `day-${p.key}`, heading: p.long }); last = p.key; }
      out.push(e);
    }
    return { lead: top, rows: out };
  }, [events, filter, town, allOn, home, now, language, t]);

  const nothing = !loading && !lead && rows.length === 0 && !onlyDrops;
  const filtered = nothing && events.length > 0;
  const emptyKey = error ? 'err' : 'empty'; const list = onlyDrops ? [] : rows;

  return (
    // Drawn whole: a programme is a few dozen short rows, and the windowed list stopped after its
    // first eight on the web, so later events could not be reached.
    <ScrollView style={styles.screen} contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}>
        <View>
          <AppText variant="display" accessibilityRole="header" style={styles.title}>{town || towns.length < 2 ? t('ev.title', { city: townName(town ?? towns[0] ?? home) }) : t('ev.titleAll')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.intro}>{t('ev.lead')}</AppText>
          {events.length || hasDrops ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={[styles.filters, { paddingHorizontal: gutter }]}>
              {[...FILTERS.filter((f) => ALWAYS.includes(f.key) || f.key === filter || events.some((e) => { const b = eventBucket(e, now); return b && f.match(e, b); })), ...(hasDrops ? [{ key: 'exclusive', label: 'ev.fExclusive' }] : [])].map((f) => (
                <Chip key={f.key} label={t(f.label)} selected={filter === f.key} onPress={() => (f.key === 'trips' && onTrips ? onTrips() : setFilter(f.key))} />
              ))}
            </ScrollView>
          ) : null}
          {towns.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t('ev.byTown')} style={{ marginHorizontal: -gutter }} contentContainerStyle={[styles.filters, { paddingHorizontal: gutter }]}>
              {[null, ...towns].map((c) => <Chip key={c ?? 'all'} label={c ? townName(c) : t('ev.allTowns')} selected={town === c} onPress={() => setTown(c)} />)}
            </ScrollView>
          ) : null}
          {lead ? <EventLead event={lead} onPress={onPressEvent} wide={isDesktop} now={now} /> : null}
          {hasDrops && ((filter === 'all' && !town) || onlyDrops) ? (
            <View style={styles.exclusives}>
              <AppText variant="heading" accessibilityRole="header">{t('ev.exclusives')}</AppText>
              <AppText variant="body" color={colors.textLo} style={styles.exclusivesB}>{t('ev.exclusivesB')}</AppText>
              <InlineDrop market={market} />
            </View>
          ) : null}
        </View>
      {list.map((item) => (item.more ? <View key={item.id} style={styles.more}><Button full={false} variant="secondary" label={t('ev.moreOn', { n: item.more })} onPress={() => setAllOn(true)} /></View> : item.heading
        ? <AppText key={item.id} variant="heading" accessibilityRole="header" style={styles.day}>{item.heading}</AppText>
        : <EventRow key={item.id} event={item} onPress={onPressEvent} now={now} />))}
      {list.length ? null : loading ? <Spinner color={colors.accent} style={styles.loader} /> : nothing ? (
        <View style={styles.empty}>
          <AppText variant="title">{t(filtered ? 'ev.noneFilter' : `ev.${emptyKey}Title`)}</AppText>
          <AppText variant="body" color={colors.textLo}>{t(filtered ? 'ev.noneFilterB' : `ev.${emptyKey}Body`)}</AppText>
          <View style={styles.emptyActions}>
            <Button full={false} label={t(filtered ? 'ev.showAll' : error ? 'shop.retry' : 'ev.emptyAction')} onPress={filtered ? () => { setFilter('all'); setTown(null); } : error ? reload : onExplore} />
          </View>
        </View>
      ) : null}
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
    </ScrollView>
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
  more: { flexDirection: 'row', marginTop: space.base },
  day: { marginTop: space.xl, paddingBottom: space.sm, borderBottomWidth: 2, borderBottomColor: colors.textHi },
  loader: { marginTop: space.xxl },
  empty: { gap: space.sm, paddingVertical: space.xl, maxWidth: 480 },
  emptyActions: { flexDirection: 'row', marginTop: space.md },
  plan: { marginTop: space.xxl, gap: space.xs, maxWidth: 560 },
});
