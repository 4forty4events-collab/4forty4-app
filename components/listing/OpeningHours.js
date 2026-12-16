// Opening hours on a place page. The week is shown in the venue's own words (as the
// source gave them); the live "open now" line appears only when today's hours parse
// cleanly, computed on the venue city's clock. Unknown is shown as unknown.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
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
  return `${hhmm(r.open)}–${hhmm(r.close)}`;
}

export function OpeningHours({ hours, market }) {
  const { t } = useLocale();
  // Re-evaluate every minute so "closes in" stays true while the page is open.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60e3);
    return () => clearInterval(id);
  }, []);
  const now = marketNow(market);
  const rows = weekRows(hours, now);
  if (!rows.length) return null;
  const st = hoursStatus(hours, now);

  let line = null;
  let tone = colors.textLo;
  if (st?.open) {
    tone = colors.success;
    line = st.closesInMins != null ? t('place.openClosesIn', { span: span(st.closesInMins, t) }) : t('place.openNow');
  } else if (st) {
    tone = colors.textLo;
    line = st.opensInMins != null ? t('place.closedOpensIn', { span: span(st.opensInMins, t) }) : t('place.closedNow');
  }

  return (
    <View style={styles.block}>
      <AppText variant="caption" color={colors.textMute} style={styles.label}>{t('place.openingHours')}</AppText>
      {line ? <AppText variant="bodySemi" color={tone} style={styles.status}>{line}</AppText> : null}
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
  block: { marginTop: space.lg },
  label: { marginBottom: 6, letterSpacing: 1 },
  status: { marginBottom: space.sm },
  table: { borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, paddingHorizontal: space.sm, gap: space.md },
  today: { backgroundColor: colors.bgElevated },
  day: { minWidth: 120 },
});
