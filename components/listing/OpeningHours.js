// Opening hours on a place page. The week is shown in the venue's own words (as the
// source gave them); the live "open now" line appears only when today's hours parse
// cleanly, computed on the venue city's clock. Unknown is shown as unknown.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { hoursStatus, weekRows, marketNow } from '../../lib/live/venueHours';

function span(mins) {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function OpeningHours({ hours, market }) {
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
    line = st.closesInMins != null ? `Open now · closes in ${span(st.closesInMins)}` : 'Open now';
  } else if (st) {
    tone = colors.textLo;
    line = st.opensInMins != null ? `Closed · opens in ${span(st.opensInMins)}` : 'Closed now';
  }

  return (
    <View style={styles.block}>
      <AppText variant="caption" color={colors.textMute} style={styles.label}>OPENING HOURS</AppText>
      {line ? <AppText variant="bodySemi" color={tone} style={styles.status}>{line}</AppText> : null}
      <View style={styles.table}>
        {rows.map((r) => (
          <View key={r.day} style={[styles.row, r.today && styles.today]}>
            <AppText variant={r.today ? 'bodySemi' : 'body'} color={r.today ? colors.textHi : colors.textLo} style={styles.day}>
              {r.today ? `${r.day} (today)` : r.day}
            </AppText>
            <AppText variant={r.today ? 'bodySemi' : 'body'} color={r.today ? colors.textHi : colors.textLo}>{r.text}</AppText>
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
