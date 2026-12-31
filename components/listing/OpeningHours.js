// Opening hours on a place page. The week is shown in the venue's own words (as the
// source gave them); the live "open now" line appears only when today's hours parse
// cleanly, computed on the venue city's clock. Unknown is shown as unknown.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { hoursStatus, weekRows, marketNow, parseDayRange } from '../../lib/live/venueHours';
import { useLocale } from '../../providers/LocaleProvider';

function span(mins, t) {
  if (mins < 60) return t('now.mins', { n: mins });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? t('now.hm', { h, m }) : t('now.hours', { n: h });
}

const hhmm = (mins) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
// A day's hours on the 24-hour clock Algeria uses ("11:00–00:00"); the source's own
// words when we can't parse them, so nothing is ever reinterpreted wrongly.
function dayText(text, t) {
  const r = parseDayRange(text);
  if (!r) return text;
  if (r.closed) return t('place.closed');
  if (r.allDay) return t('place.open24');
  return (r.ranges ?? [r]).map((x) => `${hhmm(x.open)}–${hhmm(x.close)}`).join(', ');
}

// Re-evaluated every minute, so "closes in" stays true while the page is open.
function useHours(hours, market) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60e3);
    return () => clearInterval(id);
  }, []);
  const now = marketNow(market);
  return { rows: weekRows(hours, now), st: hoursStatus(hours, now) };
}

// "Open now, closes in 2 h": the first thing to know about a place. Silent when the source
// gave no hours we can read.
export function OpenLine({ hours, market, style }) {
  const { t } = useLocale();
  const { st } = useHours(hours, market);
  if (!st) return null;
  const line = st.open
    ? (st.closesInMins != null ? t('place.openClosesIn', { span: span(st.closesInMins, t) }) : t('place.openNow'))
    : (st.opensInMins != null ? t('place.closedOpensIn', { span: span(st.opensInMins, t) }) : t('place.closedNow'));
  return (
    <View style={[styles.line, style]}>
      <View style={[styles.lamp, st.open ? styles.lampOn : null]} />
      <AppText variant="bodySemi" color={st.open ? colors.success : colors.textLo}>{line}</AppText>
    </View>
  );
}

export function OpeningHours({ hours, market }) {
  const { t } = useLocale();
  const { rows } = useHours(hours, market);
  if (!rows.length) return null;

  return (
    <View style={styles.block}>
      <AppText variant="heading" accessibilityRole="header" style={styles.label}>{t('place.openingHours')}</AppText>
      <View style={styles.table}>
        {rows.map((r) => (
          <View key={r.day} style={[styles.row, r.today && styles.today]}>
            <AppText variant={r.today ? 'bodySemi' : 'body'} color={r.today ? colors.textHi : colors.textLo} style={styles.day}>
              {r.today ? t('place.today', { day: t(`place.d_${r.day}`) }) : t(`place.d_${r.day}`)}
            </AppText>
            <AppText variant={r.today ? 'bodySemi' : 'body'} color={r.today ? colors.textHi : colors.textLo}>{dayText(r.text, t)}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: space.xl },
  label: { marginBottom: space.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lamp: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: colors.lineStrong },
  lampOn: { backgroundColor: colors.success, borderColor: colors.success },
  table: { borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, gap: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  today: { borderBottomColor: colors.textHi },
  day: { minWidth: 120 },
});
