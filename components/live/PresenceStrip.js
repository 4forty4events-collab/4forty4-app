import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// Group presence for a live outing.
//
// The important thing about this component is what it CANNOT show: where anyone is.
// `trip_presence` stores a single word per person — en_route / walking / driving / arrived / running_late /
// offline — and no coordinates at all, so there is no position here to leak even by
// accident. That is a schema decision, not a UI one: a map of your friends' live
// locations is a different product with a different risk profile, and Purday deliberately
// answers the only question a group actually asks ("are they nearly here?") without it.
//
// Presence is also self-set. Nothing infers "arrived" from a GPS reading and publishes it
// to the group — you say where you are in the run of the evening, or you say nothing.

export const PRESENCE_STATES = [
  // walking/driving are self-reported words like the rest — nothing measures speed.
  { id: 'en_route', label: 'On my way', glyph: '🧭', color: colors.accent2 },
  { id: 'walking', label: 'Walking over', glyph: '🚶', color: colors.accent2 },
  { id: 'driving', label: 'Driving over', glyph: '🚗', color: colors.accent2 },
  { id: 'arrived', label: 'I’m here', glyph: '📍', color: colors.success },
  { id: 'running_late', label: 'Running late', glyph: '⏳', color: colors.accent },
];

const BY_ID = Object.fromEntries(PRESENCE_STATES.map((s) => [s.id, s]));

export function presenceLabel(state) {
  return BY_ID[state]?.label ?? null;
}

// `people` is the roster (for names); `presence` is [{ userId, state, updatedAt }].
export function PresenceStrip({ presence = [], mine, onSetPresence, busy, names = {}, readOnly = false }) {
  // Only people who have actually said something are listed. Rendering every participant
  // as "offline" would turn silence into a status, and silence usually just means the
  // app isn't open.
  const { t } = useLocale();
  const label = (id) => (BY_ID[id] ? t(`pres.${id}`) : id);
  const active = presence.filter((p) => p.state && p.state !== 'offline');

  return (
    <View style={styles.wrap}>
      {/* Hidden rather than disabled for a non-participant: set_trip_presence() refuses
          anyone off the roster, so a greyed-out picker would just be an invitation to
          tap something that cannot work. Reading where people are is still allowed. */}
      <View style={[styles.chips, readOnly && styles.hidden]}>
        {readOnly ? null : PRESENCE_STATES.map((s) => {
          const on = mine === s.id;
          return (
            <TouchableOpacity
              key={s.id}
              style={[styles.chip, on && { backgroundColor: s.color, borderColor: s.color }]}
              onPress={() => onSetPresence?.(on ? 'offline' : s.id)}
              disabled={busy}
              accessibilityRole="button"
              aria-pressed={on}
              accessibilityLabel={on ? t('pres.selected', { s: label(s.id) }) : label(s.id)}
            >
              <AppText variant="caption" color={on ? colors.onAccent : colors.textLo}>
                {s.glyph}  {label(s.id)}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {active.length ? (
        <View style={styles.others}>
          {active.map((p) => {
            const meta = BY_ID[p.state];
            const who = names[p.userId] ?? t('pres.someone');
            return (
              <AppText key={p.userId} variant="caption" color={colors.textLo} style={styles.otherLine}>
                <AppText variant="caption" color={meta?.color ?? colors.textLo}>{meta?.glyph} </AppText>
                {who} · {meta ? label(p.state) : p.state}
              </AppText>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12 },
  hidden: { display: 'none' },
  others: { gap: 3 },
  otherLine: { lineHeight: 17 },
});
