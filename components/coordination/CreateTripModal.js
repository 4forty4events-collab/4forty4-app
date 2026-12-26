import React, { useEffect, useState } from 'react';
import {
  Modal, View, TextInput, TouchableOpacity, Alert, StyleSheet, Pressable,
} from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { useCreateTrip } from '../../lib/coordination/hooks';
import { useEditOuting } from '../../lib/coordination/joining';
import { intlLocale } from '../../lib/i18n/intl';
import { CalendarRangePicker } from './CalendarRangePicker';
import { AppText, colors, space, radius, fonts, tint } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { KeyboardAwareView, fitSheet } from '../ui/KeyboardAwareView';

// With `trip`, the same sheet edits that outing's name and dates.
export function CreateTripModal({ visible, onClose, userId, market, onCreated, trip = null }) {
  const { t, language } = useLocale();
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const create = useCreateTrip(userId);
  const edit = useEditOuting(trip?.id, userId);
  useEffect(() => { if (visible && trip) { setTitle(trip.title ?? ''); setStart(trip.startDate ?? ''); setEnd(trip.endDate ?? ''); } }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'long' });
  const dateSummary = start ? (end && end !== start ? `${day(start)} – ${day(end)}` : day(start)) : null;

  const close = () => { setTitle(''); setStart(''); setEnd(''); setIsPublic(false); onClose(); };
  const submit = () => {
    if (!title.trim()) return;
    const v = { title: title.trim(), startDate: start || null, endDate: end || null };
    if (trip) { edit.mutate(v, { onSuccess: close, onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) }); return; }
    create.mutate(
      { ...v, market, isPublic },
      { onSuccess: (made) => { close(); onCreated?.(made); }, onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) },
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAwareView style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={close} />
        {/* KeyboardAwareView handles tap-to-dismiss natively only (web would blur the
            focused TextInput on each click); the backdrop handles outside taps. */}
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <AppText variant="title" style={styles.title}>{t(trip ? 'out.editDetails' : 'coordination.createTrip')}</AppText>

          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('coordination.tripTitle')}</AppText>
          <TextInput accessibilityLabel={t('coordination.tripTitle')} maxLength={120} style={styles.input} value={title} onChangeText={setTitle} placeholderTextColor={colors.textMute} />

          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('coordination.dates')}</AppText>
          <TouchableOpacity accessibilityRole="button" style={styles.dateField} onPress={() => setPickerOpen(true)} activeOpacity={0.7}>
            <AppText variant="bodyMed" color={dateSummary ? colors.textHi : colors.textMute}>
              {dateSummary ?? t('coordination.selectDates')}
            </AppText>
            <Icon name="calendar" size={18} color={colors.textLo} />
          </TouchableOpacity>

          {trip ? null : (
            <>
              <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('join.who')}</AppText>
              <View accessibilityRole="radiogroup" style={styles.who}>
                {[[false, 'lock', 'join.mine', 'join.mineSub'], [true, 'globe', 'join.all', 'join.allSub']].map(([v, icon, label, sub]) => (
                  <Pressable key={label} onPress={() => setIsPublic(v)} accessibilityRole="radio" accessibilityState={{ checked: isPublic === v }} aria-checked={isPublic === v} style={[styles.choice, isPublic === v && styles.chosen]}>
                    <Icon name={icon} size={20} color={isPublic === v ? colors.accent : colors.textLo} />
                    <View style={{ flex: 1 }}><AppText variant="bodySemi">{t(label)}</AppText><AppText variant="meta" color={colors.textLo}>{t(sub)}</AppText></View>
                    {isPublic === v ? <Icon name="check" size={18} color={colors.accent} /> : null}
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <Button
            label={t(trip ? 'common.saveChanges' : 'coordination.createTrip')}
            loading={create.isPending || edit.isPending}
            disabled={!title.trim()}
            onPress={submit}
            style={styles.submit}
          />
        </View>
      </KeyboardAwareView>

      <CalendarRangePicker
        visible={pickerOpen}
        initialStart={start || null}
        initialEnd={end || null}
        onClose={() => setPickerOpen(false)}
        onConfirm={(s, e) => { setStart(s ?? ''); setEnd(e ?? ''); }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { ...fitSheet, backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, padding: space.lg, paddingBottom: space.xxl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.base },
  title: { marginBottom: space.xs },
  label: { marginTop: space.base, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.md, padding: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  dateField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.md, paddingVertical: 13, paddingHorizontal: 12 },
  who: { gap: space.sm },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, minHeight: 56 },
  chosen: { borderColor: colors.accent, backgroundColor: colors.bgBase },
  submit: { marginTop: space.lg },
});
