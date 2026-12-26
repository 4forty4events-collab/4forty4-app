import React, { useState } from 'react';
import { fitSheet } from '../ui/KeyboardAwareView';
import { Modal, View, TouchableOpacity, FlatList, ActivityIndicator, StyleSheet } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';

const dayText = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) : '');
import { useNavigation } from '@react-navigation/native';
import { useCreateTrip, useMyTrips } from '../../lib/coordination/hooks';
import { errorText } from '../../lib/i18n/errors';
import { Button } from '../ui/Button';
import { addTripItem } from '../../lib/coordination/coordinationRepository';
import { proposeCandidate } from '../../lib/coordination/shortlist';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { RouteMark } from '../ui/RouteMark';
import { Icon } from '../ui/Icon';

// Append order that stays small + monotonically increasing, so a stop added later
// sorts after earlier ones within its (null) day. User can reorder afterwards.
export const appendSortOrder = () => Math.max(0, Math.floor(Date.now() / 1000) - 1700000000);

// Self-contained "Add to trip" bottom sheet (dark). Drop it anywhere a venue is
// shown (detail screen, discovery feed); it loads the user's OWN editable trips
// and inserts the venue via the SAME trip_items path the chat curator uses — no AI.
export function AddToTripSheet({ visible, onClose, userId, venue }) {
  const { t } = useLocale();
  const qc = useQueryClient();
  const { data: trips = [], isLoading } = useMyTrips(userId);
  const [busyId, setBusyId] = useState(null);
  const [doneTitle, setDoneTitle] = useState(null);
  const [doneStops, setDoneStops] = useState(0);
  const [error, setError] = useState(null);
  const navigation = useNavigation();
  const create = useCreateTrip(userId);
  const [suggested, setSuggested] = useState(null);

  // Editors can add straight to the plan; anyone on an outing can suggest it for a vote.
  const isEditor = (tr) => tr.myRole === 'owner' || tr.myRole === 'editor';
  const editable = trips;

  const close = () => { setDoneTitle(null); setSuggested(null); setError(null); setBusyId(null); onClose?.(); };

  const pick = async (tr) => {
    if (!venue?.id || busyId) return;
    setError(null);
    setBusyId(tr.id);
    try {
      await addTripItem(tr.id, { type: venue.kind === 'event' ? 'event' : 'venue', id: venue.id }, { addedBy: userId, sortOrder: appendSortOrder() });
      qc.invalidateQueries({ queryKey: ['tripItinerary', tr.id] });
      setDoneStops((tr.itemCount ?? 0) + 1);
      setDoneTitle(tr.title);
      setTimeout(close, 1500);
    } catch (e) {
      setError(errorText(e, t));
      setBusyId(null);
    }
  };

  // Nobody should have to leave an event to start an outing for it: same name, same days.
  const startNew = async () => {
    if (!venue?.id || busyId) return;
    setError(null); setBusyId('new');
    try {
      const trip = await create.mutateAsync({ title: (venue.name ?? '').slice(0, 80), market: venue.market, startDate: venue.startDate ?? null, endDate: venue.endDate ?? null });
      await addTripItem(trip.id, { type: venue.kind === 'event' ? 'event' : 'venue', id: venue.id }, { addedBy: userId, sortOrder: appendSortOrder() });
      close(); navigation.navigate('TripWorkspace', { tripId: trip.id, title: trip.title, myRole: 'owner', justCreated: true });
    } catch (e) { setError(errorText(e, t)); setBusyId(null); }
  };

  const suggest = async (tr) => {
    if (!venue?.id || busyId) return;
    setError(null);
    setBusyId(`s-${tr.id}`);
    try {
      const r = await proposeCandidate(tr.id, { kind: venue.kind === 'event' ? 'event' : 'venue', id: venue.id });
      qc.invalidateQueries({ queryKey: ['tripShortlist', tr.id] });
      setDoneTitle(null);
      setError(null);
      setSuggested(t(r.alreadyThere ? 'travel.alreadySuggested' : 'travel.suggested', { trip: tr.title }));
      setTimeout(close, 1400);
    } catch (e) {
      setError(errorText(e, t));
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={close} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <AppText variant="title">{t('coordination.addToTrip')}</AppText>
        {venue?.name ? <AppText variant="body" color={colors.textLo} numberOfLines={1} style={styles.venueName}>{venue.name}</AppText> : null}

        {suggested ? (
          <View style={styles.doneBox} role="status" aria-live="polite">
            <Icon name="check" size={24} color={colors.success} />
            <AppText variant="bodySemi" style={styles.doneText}>{suggested}</AppText>
          </View>
        ) : doneTitle ? (
          <View style={styles.doneBox} role="status" aria-live="polite">
            {/* The stop joins the route: the outing's real stop count, the new one landing lime. */}
            <RouteMark stops={doneStops + 1} joined />
            <AppText variant="bodySemi" style={styles.doneText}>{t('coordination.addedToTrip').replace('{trip}', doneTitle)}</AppText>
          </View>
        ) : !userId ? (
          <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('common.signInToContinue')}</AppText>
        ) : isLoading ? (
          <ActivityIndicator accessibilityLabel={t('out.loading')} color={colors.accent} style={{ marginVertical: 24 }} />
        ) : editable.length === 0 ? (
          <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('coordination.noEditableTrips')}</AppText>
        ) : (
          <FlatList
            data={editable}
            keyExtractor={(tr) => tr.id}
            style={{ maxHeight: 320 }}
            renderItem={({ item: tr }) => (
              <View style={styles.tripRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="bodySemi" numberOfLines={1}>{tr.title}</AppText>
                  {tr.startDate ? <AppText variant="meta" color={colors.textLo} style={styles.tripDates}>{dayText(tr.startDate)}{tr.endDate && tr.endDate !== tr.startDate ? ` → ${dayText(tr.endDate)}` : ''}</AppText> : null}
                </View>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('travel.suggestVoteIn', { trip: tr.title })} style={styles.rowBtn} onPress={() => suggest(tr)} disabled={!!busyId}>
                  {busyId === `s-${tr.id}` ? <ActivityIndicator accessibilityLabel={t('out.loading')} color={colors.accent} /> : <AppText variant="label" color={colors.accent2}>{t('travel.suggestVote')}</AppText>}
                </TouchableOpacity>
                {isEditor(tr) ? (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('travel.addTo', { trip: tr.title })} style={[styles.rowBtn, styles.rowAdd]} onPress={() => pick(tr)} disabled={!!busyId}>
                    {busyId === tr.id ? <ActivityIndicator accessibilityLabel={t('out.loading')} color={colors.onAccent} /> : <AppText variant="label" color={colors.onAccent}>{t('travel.add')}</AppText>}
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          />
        )}

        {userId && venue?.market && !isLoading && !doneTitle && !suggested ? <Button label={t('out.newWith')} icon="plus" variant={editable.length ? 'secondary' : 'primary'} loading={busyId === 'new'} disabled={!!busyId} onPress={startNew} style={styles.newBtn} /> : null}
        {error ? <AppText variant="label" color={colors.danger} style={styles.error}>{error}</AppText> : null}

        <TouchableOpacity accessibilityRole="button" style={styles.cancelBtn} onPress={close}>
          <AppText variant="meta" color={colors.textLo}>{t('common.cancel')}</AppText>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { ...fitSheet, position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, padding: space.lg, paddingBottom: space.xxl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.base },
  venueName: { marginTop: 2, marginBottom: space.sm },
  empty: { textAlign: 'center', marginVertical: 24 },
  tripRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.base, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  tripDates: { marginTop: 2 },
  rowBtn: { minHeight: 40, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  rowAdd: { backgroundColor: colors.accent, borderColor: colors.accent },
  doneBox: { alignItems: 'center', gap: space.md, paddingVertical: space.xl, marginVertical: space.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  doneText: { textAlign: 'center' },
  error: { marginTop: space.sm, textAlign: 'center' },
  newBtn: { marginTop: space.base },
  cancelBtn: { marginTop: space.base, paddingVertical: space.md, alignItems: 'center' },
});
