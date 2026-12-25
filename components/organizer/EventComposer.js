import React, { useState } from 'react';
import {
  Modal, View, TextInput, ScrollView, TouchableOpacity, Image, Alert, StyleSheet,
} from 'react-native';
import { KeyboardAwareView } from '../ui/KeyboardAwareView';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { CATEGORIES } from '../../lib/categories';
import { uploadBlobToR2 } from '../../lib/r2';
import { eventFormProblem, eventTimes, formEnd } from '../../lib/events/form';
import { useSaveEvent } from '../../lib/organizer/hooks';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Spinner } from '../ui/Spinner';
import { imageVariant } from '../../lib/images/variants';

const OFFSET_H = { DZ: 1, ZW: 2 };
function formDates(ev) {
  const s = ev?.startTime ? new Date(Date.parse(ev.startTime) + (OFFSET_H[ev.market] ?? 0) * 3600e3).toISOString() : '';
  const end = formEnd(ev);
  return { date: s.slice(0, 10), time: ev?.startTimeKnown === false ? '' : s.slice(11, 16), endDate: end.date, endTime: end.time, durationDays: ev?.durationDays ?? 1, destination: ev?.destination ?? '', bookingUrl: ev?.bookingUrl ?? '' };
}

export function EventComposer({ visible, onClose, userId, organizerId, market, venues = [], existing }) {
  const { t } = useLocale();
  const [title, setTitle] = useState(existing?.title ?? '');
  const [f, setF] = useState(() => formDates(existing));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const [venueId, setVenueId] = useState(existing?.venueId ?? (venues[0]?.id ?? null));
  const [category, setCategory] = useState(existing?.category ?? 'music_event');
  const [price, setPrice] = useState(existing?.price != null ? String(existing.price) : '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(existing?.imageUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const save = useSaveEvent(userId, organizerId, existing?.id);

  const addCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (res.canceled) return;
    setUploading(true);
    try {
      const blob = await (await fetch(res.assets[0].uri)).blob();
      setCoverUrl(await uploadBlobToR2(blob, res.assets[0].mimeType ?? 'image/jpeg'));
    } catch (e) { Alert.alert(t('ev.notSaved'), errorText(e, t)); } finally { setUploading(false); }
  };

  const problem = eventFormProblem({ ...f, market });
  const typed = !!f.date.trim();
  const canSave = title.trim() && !problem;

  const submit = () => {
    if (!canSave) return;
    const patch = {
      title: title.trim(), category, description,
      price: price === '' ? null : Number(price),
      currency: market === 'ZW' ? 'USD' : 'DZD',
      coverImageUrl: coverUrl, venueId, market,
      ...eventTimes({ ...f, market }),
      destination: f.destination.trim() || null, bookingUrl: f.bookingUrl.trim() || null,
    };
    save.mutate(patch, { onSuccess: onClose, onError: (e) => Alert.alert(t('ev.notSaved'), errorText(e, t)) });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
       <KeyboardAwareView style={styles.flex}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" onPress={onClose} hitSlop={10} accessibilityLabel={t('common.cancel')}><AppText style={styles.close}>✕</AppText></TouchableOpacity>
          <AppText variant="heading">{existing ? t('organizer.editEvent') : t('organizer.newEvent')}</AppText>
          <View style={{ width: 24 }} />
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('organizer.eventTitle')}</AppText>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} accessibilityLabel={t('organizer.eventTitle')} placeholderTextColor={colors.textMute} />

          {[['date', 'startDate', '2026-12-31'], ['time', 'startTime', '20:00'], ['endDate', 'lastDay', ''], ['endTime', 'endTime', ''], ['destination', 'destination', ''], ['bookingUrl', 'bookingUrl', 'https://']].map(([k, label, ph]) => (
            <View key={k}>
              <AppText variant="meta" color={colors.textLo} style={styles.label}>{t(`organizer.${label}`)}</AppText>
              <TextInput style={styles.input} value={f[k]} onChangeText={set(k)} placeholder={ph} placeholderTextColor={colors.textMute} accessibilityLabel={t(`organizer.${label}`)} autoCapitalize="none" />
            </View>
          ))}
          {typed && problem ? <AppText variant="caption" color={colors.danger} style={styles.label}>{t(`organizer.p_${problem.k}`)}</AppText> : null}

          {venues.length > 0 ? (
            <>
              <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('organizer.myVenues')}</AppText>
              <View style={styles.wrapRow}>
                {venues.map((v) => (
                  <Chip key={v.id} label={v.title} selected={venueId === v.id} onPress={() => setVenueId(v.id)} style={styles.venueChip} />
                ))}
              </View>
            </>
          ) : null}

          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('ev.kind')}</AppText>
          <View style={styles.wrapRow}>
            {CATEGORIES.map((c) => (
              <Chip key={c} label={t(`now.c_${c}`)} selected={category === c} onPress={() => setCategory(c)} />
            ))}
          </View>

          <AppText variant="meta" color={colors.textLo} style={styles.label}>{market === 'ZW' ? 'Price (USD)' : 'Price (DZD)'}</AppText>
          <TextInput accessibilityLabel={market === 'ZW' ? 'Price (USD)' : 'Price (DZD)'} style={styles.input} value={price} onChangeText={setPrice} keyboardType="numeric" placeholderTextColor={colors.textMute} />

          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('organizer.description')}</AppText>
          <TextInput style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription} accessibilityLabel={t('organizer.description')} multiline maxLength={500} placeholderTextColor={colors.textMute} />

          <TouchableOpacity accessibilityRole="button" style={styles.coverBtn} onPress={addCover} disabled={uploading}>
            {uploading ? <Spinner color={colors.accent} /> : coverUrl ? <Image source={{ uri: imageVariant(coverUrl, 'card') }} style={styles.coverPreview} /> : <AppText color={colors.textLo}>{t('organizer.cover')}</AppText>}
          </TouchableOpacity>
          <View style={{ height: space.lg }} />
        </ScrollView>

        <View style={styles.footer}>
          <Button label={existing ? t('organizer.save') : t('organizer.create')} loading={save.isPending} disabled={!canSave} onPress={submit} />
        </View>
       </KeyboardAwareView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  close: { fontSize: 20, color: colors.textHi },
  content: { padding: space.lg },
  label: { marginTop: space.base, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.md, padding: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  venueChip: { maxWidth: 200 },
  coverBtn: { marginTop: space.base, height: 120, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  coverPreview: { width: '100%', height: '100%' },
  footer: { padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
