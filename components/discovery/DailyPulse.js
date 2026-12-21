import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, Pressable, StyleSheet } from 'react-native';
import { InlineDrop } from './InlineDrop';
import { useDailyPulse } from '../../lib/discovery/hooks/useDailyPulse';
import { eventDateParts } from '../../lib/events/status';
import { intlLocale } from '../../lib/i18n/intl';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { EventLead, EventRow } from '../events/EventRow';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';

// What's on: a programme, set by day. Events are read by date first, so this is a list with
// calendar leaves, not another wall of photo cards.
const MEASURE = 1080;

export function DailyPulse({ market, onPressEvent, onExplore }) {
  const { t, language } = useLocale();
  const { isDesktop, gutter } = useLayout();
  const { spotlight, stream, loading, error, reload } = useDailyPulse(market);
  // Statuses are about this minute, so re-read the clock while the screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30e3); return () => clearInterval(id); }, []);

  // Day headings are rows of the list, so it stays virtualised.
  const rows = useMemo(() => {
    const out = [];
    let last = null;
    for (const e of stream) {
      const p = eventDateParts(e.startTime, e.market, intlLocale(language));
      if (p.key !== last) { out.push({ id: `day-${p.key}`, day: p.long }); last = p.key; }
      out.push(e);
    }
    return out;
  }, [stream, language]);

  return (
    <FlatList
      style={styles.screen}
      data={rows}
      keyExtractor={(e) => e.id}
      renderItem={({ item }) => (item.day
        ? <AppText variant="heading" accessibilityRole="header" style={styles.day}>{item.day}</AppText>
        : <EventRow event={item} onPress={onPressEvent} now={now} />)}
      ListHeaderComponent={(
        <View>
          <AppText variant="display" accessibilityRole="header" style={styles.title}>{t('ev.title', { city: t(market === 'ZW' ? 'pp.cityZW' : 'pp.cityDZ') })}</AppText>
          <InlineDrop market={market} />
          {spotlight ? <EventLead event={spotlight} onPress={onPressEvent} wide={isDesktop} now={now} /> : null}
        </View>
      )}
      ListEmptyComponent={loading ? <Spinner color={colors.accent} style={styles.loader} /> : !spotlight ? (
        <View style={styles.empty}>
          <AppText variant="title">{t(error ? 'ev.errTitle' : 'ev.emptyTitle')}</AppText>
          <AppText variant="body" color={colors.textLo}>{t(error ? 'ev.errBody' : 'ev.emptyBody')}</AppText>
          <View style={styles.emptyActions}>
            <Button full={false} label={t(error ? 'shop.retry' : 'ev.emptyAction')} onPress={error ? reload : onExplore} />
          </View>
        </View>
      ) : null}
      contentContainerStyle={[styles.list, { paddingHorizontal: gutter }]}
      initialNumToRender={8}
      windowSize={7}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgBase },
  list: { width: '100%', maxWidth: MEASURE, alignSelf: 'center', paddingBottom: space.huge * 2 },
  title: { marginTop: space.sm, marginBottom: space.lg },
  day: { marginTop: space.xl, paddingBottom: space.sm, borderBottomWidth: 2, borderBottomColor: colors.textHi },
  loader: { marginTop: space.xxl },
  empty: { gap: space.sm, paddingVertical: space.xl, maxWidth: 480 },
  emptyActions: { flexDirection: 'row', marginTop: space.md },
});
