import React, { useMemo } from 'react';
import { intlLocale } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';
import { View, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useReducedMotion } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { outingProgress, currentStop, distanceToStop } from '../../lib/live/progress';
import { companionMessage } from '../../lib/live/companion';
import { hoursStatus, todayHoursText } from '../../lib/live/venueHours';
import { formatDistance } from '../../lib/geo';
import { PresenceStrip } from './PresenceStrip';
import { LiveDot } from './LiveDot';

// The live dashboard: what an outing looks like while it is actually happening.
//
// Every figure on it is computed by lib/live/progress.js from real rows, and anything
// unknowable is OMITTED rather than shown as zero (Design Bible §3.5). Specifically:
//
//   · elapsed          only once the trip has a started_at
//   · finish estimate  only once at least one stop has both an arrival and a completion,
//                      because before that there is no measured pace and any ETA would be
//                      a guess dressed as a number
//   · distance         only with a location fix AND a stop that has coordinates
//
// There is deliberately no "distance travelled" tile. Location is sampled in the
// foreground only, so any such figure would measure how often the app happened to be
// open rather than how far anyone walked.

function Tile({ value, label }) {
  if (value == null) return null;   // an unknown stat is absent, never a zero
  return (
    <View style={styles.tile}>
      <AppText variant="heading" color={colors.textHi}>{value}</AppText>
      <AppText variant="caption" color={colors.textMute}>{label}</AppText>
    </View>
  );
}

function clockOf(date) {
  if (!date) return null;
  return date.toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit' });
}

// `canEdit` (owner/editor) gates the controls that drive the outing; `canSetPresence`
// (anyone on the roster, including a viewer) gates only the presence chips.
//
// This split is not cosmetic. can_edit_trip() rejects a viewer, and set_trip_presence()
// rejects a non-participant, so rendering these controls to everyone meant a visitor on
// a public live outing saw Check in / Done here / Skip / End outing and a presence
// picker, every one of which raised 'not allowed' on the server. Buttons that can only
// fail are worse than absent ones.
export function LiveOutingPanel({
  trip, items, coords, locationStatus,
  presence = [], myPresence, onSetPresence, presenceBusy, names,
  onCheckIn, onNavigate, onComplete, onSkip, onEnd, busy,
  canEdit = false, canSetPresence = false,
}) {
  const { t: tl } = useLocale();
  const reduced = useReducedMotion();
  const progress = useMemo(() => outingProgress(trip, items), [trip, items]);
  const stop = useMemo(() => currentStop(items), [items]);
  const distanceM = useMemo(() => distanceToStop(coords, stop), [coords, stop]);

  // At most one companion line, chosen by priority — it cannot queue up and cannot
  // invent anything, because every branch is derived from a distance, a published
  // opening time, or a time the user set themselves. See lib/live/companion.js.
  const msg = useMemo(
    () => companionMessage({ stop, coords, distanceM }),
    [stop, coords, distanceM],
  );

  const eta = clockOf(progress.etaFinish);
  const elapsed = progress.elapsedMins == null ? null
    : progress.elapsedMins >= 60
      ? tl('live.hm', { h: Math.floor(progress.elapsedMins / 60), m: progress.elapsedMins % 60 })
      : tl('live.m', { m: progress.elapsedMins });

  const arrived = !!stop?.arrivedAt;

  // The venue's own published hours, in the venue's own words. venueHours returns null
  // for anything it cannot parse confidently, and we render nothing in that case — a
  // wrong "closes in 20 minutes" is worse than no answer, because it would send someone
  // running to a place that is open until one.
  const hours = useMemo(() => (stop ? hoursStatus(stop.hours) : null), [stop]);
  const hoursText = useMemo(() => (stop ? todayHoursText(stop.hours) : null), [stop]);

  return (
    <View style={styles.panel}>
      <View style={styles.headRow}>
        <LiveDot animate={!reduced} />
        <AppText variant="caption" color={colors.success}>{tl('live.liveNow')}</AppText>
        <View style={{ flex: 1 }} />
        <AppText variant="caption" color={colors.textMute}>
          {progress.total ? tl('live.stopOf', { i: Math.min(progress.index, progress.total), n: progress.total }) : null}
        </AppText>
      </View>

      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress.percent}%` }]} />
      </View>

      <View style={styles.tiles}>
        <Tile value={progress.done || null} label={tl('live.done')} />
        <Tile value={elapsed} label={tl('live.elapsed')} />
        <Tile value={progress.avgStopMins != null ? tl('live.m', { m: progress.avgStopMins }) : null} label={tl('live.perStop')} />
        <Tile value={eta} label={tl('live.finish')} />
      </View>

      {/* The current stop, and everything you can do about it right now. */}
      {stop ? (
        <View style={styles.stopCard}>
          <AppText variant="caption" color={colors.accent2}>{tl('live.now')}</AppText>
          <AppText variant="heading" numberOfLines={2}>{stop.title ?? tl('live.thisStop')}</AppText>

          {distanceM != null ? (
            <AppText variant="label" color={colors.textLo}>
              {distanceM < 100 ? tl('live.rightHere') : tl('live.away', { d: formatDistance(distanceM) })}
              {stop.checkinVerified ? tl('live.arrivalConfirmed') : ''}
            </AppText>
          ) : locationStatus === 'denied' ? (
            // Honest about the consequence rather than silently degrading: without a fix
            // the server has nothing to measure, so a check-in here cannot be confirmed.
            <AppText variant="label" color={colors.textMute}>
              {tl('live.locOff')}
            </AppText>
          ) : null}

          {hoursText ? (
            <AppText variant="label" color={hours && !hours.open ? colors.danger : colors.textLo}>
              {hours?.open === false ? tl('live.closedNow') : tl('live.openToday')} · {hoursText}
            </AppText>
          ) : null}

          {msg ? (
            <View style={[styles.msg, msg.tone === 'urgent' && styles.msgUrgent, msg.tone === 'good' && styles.msgGood]}>
              <AppText variant="body" color={colors.textHi}>{msg.k ? tl(`live.cm_${msg.k}`, { ...msg.v, name: stop?.title ?? tl('live.thisStop') }) : msg.text}</AppText>
            </View>
          ) : null}

          <View style={styles.actions}>
            {canEdit && !arrived ? (
              <TouchableOpacity style={[styles.action, styles.actionPrimary]} onPress={() => onCheckIn?.(stop)} disabled={busy}
                accessibilityRole="button" accessibilityLabel={tl('live.checkInA11y', { s: stop.title ?? tl('live.thisStop') })}>
                {busy ? <ActivityIndicator accessibilityLabel={tl('money.loading')} size="small" color={colors.onAccent} />
                      : <AppText variant="bodySemi" color={colors.onAccent}>{tl('live.checkIn')}</AppText>}
              </TouchableOpacity>
            ) : canEdit ? (
              <TouchableOpacity style={[styles.action, styles.actionPrimary]} onPress={() => onComplete?.(stop)} disabled={busy}
                accessibilityRole="button" accessibilityLabel={tl('live.doneA11y', { s: stop.title ?? tl('live.thisStop') })}>
                <AppText variant="bodySemi" color={colors.onAccent}>{tl('live.doneHere')}</AppText>
              </TouchableOpacity>
            ) : null}

            {stop.lat != null || stop.googleMapsUrl ? (
              <TouchableOpacity style={styles.action} onPress={() => onNavigate?.(stop)}
                accessibilityRole="button" accessibilityLabel={tl('live.navA11y', { s: stop.title ?? tl('live.thisStop') })}>
                <Icon name="directions" size={15} color={colors.textHi} />
                <AppText variant="label" color={colors.textHi}>{tl('live.takeMe')}</AppText>
              </TouchableOpacity>
            ) : null}

            {canEdit ? (
              <TouchableOpacity style={styles.action} onPress={() => onSkip?.(stop)} disabled={busy}
                accessibilityRole="button" accessibilityLabel={tl('live.skipA11y', { s: stop.title ?? tl('live.thisStop') })}>
                <AppText variant="label" color={colors.textLo}>{tl('live.skip')}</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : (
        <AppText variant="body" color={colors.textLo} style={styles.allDone}>
          {canEdit ? tl('live.settledEdit') : tl('live.settled')}
        </AppText>
      )}

      <View style={styles.divider} />

      <AppText variant="caption" color={colors.textMute}>{tl('live.whereEveryone')}</AppText>
      <PresenceStrip
        presence={presence}
        mine={myPresence}
        onSetPresence={canSetPresence ? onSetPresence : null}
        readOnly={!canSetPresence}
        busy={presenceBusy}
        names={names}
      />

      {canEdit ? (
        <TouchableOpacity style={styles.endBtn} onPress={onEnd} disabled={busy}
          accessibilityRole="button" accessibilityLabel={tl('live.endA11y')}>
          <AppText variant="label" color={colors.danger}>{tl('live.end')}</AppText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: space.base, marginBottom: space.md, padding: space.base, gap: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.bgElevated2, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.success, borderRadius: 2 },
  tiles: { flexDirection: 'row', gap: space.lg, flexWrap: 'wrap' },
  tile: { gap: 1 },
  stopCard: { gap: 6, paddingTop: space.sm },
  msg: { padding: space.sm, borderRadius: radius.md, backgroundColor: colors.bgElevated2, borderStartWidth: 3, borderStartColor: colors.textMute },
  msgUrgent: { borderStartColor: colors.danger },
  msgGood: { borderStartColor: colors.success },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  actionPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  allDone: { paddingVertical: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: space.xs },
  endBtn: { alignSelf: 'flex-start', paddingVertical: space.sm },
});
