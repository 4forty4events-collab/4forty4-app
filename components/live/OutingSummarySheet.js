import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { AppText, colors, space, radius } from '../../lib/theme';
import { outingProgress } from '../../lib/live/progress';
import { outingSummaryLine } from '../../lib/live/companion';

// What an outing looks like the moment it ends.
//
// The temptation with a screen like this is to congratulate — "one of your best days
// out!", "you beat your record!". Purday cannot know either of those things, so it says
// neither. outingSummaryLine() composes one sentence out of the only facts available:
// how many stops were finished, and how long it took. Nothing else is claimed.
//
// Skipped stops are shown rather than hidden. A day where you dropped two places is a
// real day, and quietly omitting them would make the count wrong.

function Stat({ n, label, tone }) {
  if (!n) return null;   // zero skipped is not a fact worth a tile
  return (
    <View style={styles.stat}>
      <AppText variant="title" color={tone ?? colors.textHi}>{n}</AppText>
      <AppText variant="caption" color={colors.textMute}>{label}</AppText>
    </View>
  );
}

export function OutingSummarySheet({ visible, onClose, trip, items, onShare }) {
  const p = useMemo(() => outingProgress(trip, items), [trip, items]);

  // Verified arrivals are counted separately because they are the only ones the SERVER
  // confirmed — the same rule as a Live post's badge. A check-in from the sofa still
  // counts as a stop done; it just isn't confirmed.
  const verified = useMemo(
    () => (items ?? []).filter((it) => it.checkinVerified).length,
    [items],
  );

  const line = outingSummaryLine({ done: p.done, skipped: p.skipped, elapsedMins: p.elapsedMins });

  return (
    <Sheet visible={visible} onClose={onClose} title="Outing complete">
      <AppText variant="bodyLg" color={colors.textHi} style={styles.line}>{line}</AppText>

      <View style={styles.stats}>
        <Stat n={p.done} label="STOPS DONE" />
        <Stat n={verified} label="CONFIRMED" tone={colors.success} />
        <Stat n={p.skipped} label="SKIPPED" tone={colors.textLo} />
      </View>

      <AppText variant="label" color={colors.textLo} style={styles.note}>
        This outing moves to your past outings. Its chat and itinerary stay exactly as
        they are — nothing is deleted.
      </AppText>

      <View style={styles.actions}>
        {onShare ? (
          <Button label="Share a memory" onPress={onShare} style={styles.btn} />
        ) : null}
        <Button label="Done" variant="secondary" onPress={onClose} style={styles.btn} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  line: { marginBottom: space.base },
  stats: { flexDirection: 'row', gap: space.xl, paddingVertical: space.sm, paddingHorizontal: space.sm, backgroundColor: colors.bgBase, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  stat: { gap: 2 },
  note: { marginTop: space.base, lineHeight: 18 },
  actions: { marginTop: space.lg, gap: space.sm },
  btn: {},
});
