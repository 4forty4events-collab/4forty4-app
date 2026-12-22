import React, { useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, TextInput, Pressable, Linking, ScrollView } from 'react-native';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { useSession } from '../../providers/SessionProvider';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { enquiryKind, KIND_FIELDS, channelsFor, channelUrl, buildEnquiryMessage, enquirySubject, defaultMessageLanguage } from '../../lib/enquiryMessage';
import { useRecordEnquiry } from '../../lib/enquiries';
import { shareContent } from '../../lib/share';

// "Enquire" on a place: the person fills in what the business needs to answer, sees the
// exact message, and sends it through the business's own channel. Recorded first (Your
// enquiries), then handed off. Purday never confirms a booking.
const NUMERIC = new Set(['adults', 'children', 'people']);
const ICON = { whatsapp: 'comment', sms: 'send', instagram: 'image', email: 'send', call: 'phone' };

export function EnquirySheet({ visible, onClose, item, onSent }) {
  const { t, language } = useLocale();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const record = useRecordEnquiry(userId);
  const kind = enquiryKind(item?.category, item?.tags);
  const fields = KIND_FIELDS[kind];
  const channels = useMemo(() => (item ? channelsFor(item) : []), [item]);
  const [lang, setLang] = useState(defaultMessageLanguage(language, item?.market));
  const [d, setD] = useState({});
  const [edited, setEdited] = useState(null);
  const [note, setNote] = useState(null);
  useEffect(() => {
    if (!visible) return;
    setD({ name: session?.user?.user_metadata?.full_name ?? '' }); setEdited(null); setNote(null);
    setLang(defaultMessageLanguage(language, item?.market));
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return null;
  const draft = buildEnquiryMessage({ kind, lang, placeName: item.title ?? item.name, details: d });
  const message = edited ?? draft;
  const set = (k) => (v) => { setEdited(null); setD((x) => ({ ...x, [k]: NUMERIC.has(k) ? v.replace(/[^0-9]/g, '').slice(0, 3) : v })); };

  const send = async (ch) => {
    setNote(null);
    try {
      await record.mutateAsync({ venueId: item.id, venueName: item.title ?? item.name, kind, channel: ch.id, message, details: d });
    } catch (e) { setNote(t('enq.couldNotSave')); return; }
    if (ch.id === 'instagram') {
      // Instagram can't be pre-filled: copy (or share) the message, then open the profile.
      await shareContent({ title: item.title, text: message }).catch(() => {});
    }
    const url = channelUrl(ch, message, enquirySubject(lang, item.title ?? item.name));
    if (url) Linking.openURL(url).catch(() => setNote(t('enq.cantOpen')));
    setNote(ch.id === 'instagram' ? t('enq.copiedIg') : t('enq.saved'));
    onSent?.(ch);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t(`enq.title_${kind}`)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <AppText variant="meta" color={colors.textLo}>{t('enq.lead', { place: item.title ?? item.name })}</AppText>
        <View style={styles.grid}>
          {fields.map((k) => (
            <View key={k} style={[styles.field, (k === 'notes' || k === 'package' || k === 'departure' || k === 'room') && styles.fieldWide]}>
              <AppText variant="label" color={colors.textLo} nativeID={`enq-${k}`}>{t(`enq.f_${k}`)}</AppText>
              <TextInput
                value={d[k] ?? ''} onChangeText={set(k)} aria-labelledby={`enq-${k}`} accessibilityLabel={t(`enq.f_${k}`)}
                placeholder={t(`enq.p_${k}`)} placeholderTextColor={colors.textMute}
                keyboardType={NUMERIC.has(k) ? 'number-pad' : 'default'} multiline={k === 'notes'}
                style={[styles.input, k === 'notes' && styles.inputTall]}
              />
            </View>
          ))}
          <View style={styles.field}>
            <AppText variant="label" color={colors.textLo}>{t('enq.f_name')}</AppText>
            <TextInput value={d.name ?? ''} onChangeText={set('name')} accessibilityLabel={t('enq.f_name')} style={styles.input} placeholderTextColor={colors.textMute} />
          </View>
          <View style={styles.field}>
            <AppText variant="label" color={colors.textLo}>{t('enq.f_contact')}</AppText>
            <TextInput value={d.contact ?? ''} onChangeText={set('contact')} accessibilityLabel={t('enq.f_contact')} placeholder={t('enq.p_contact')} keyboardType="phone-pad" style={styles.input} placeholderTextColor={colors.textMute} />
          </View>
        </View>

        <View style={styles.langRow} role="radiogroup" aria-label={t('enq.writeIn')}>
          <AppText variant="label" color={colors.textLo}>{t('enq.writeIn')}</AppText>
          {[['fr', 'Français'], ['ar', 'العربية'], ['en', 'English']].map(([k, label]) => (
            <Pressable key={k} role="radio" aria-checked={lang === k} onPress={() => { setLang(k); setEdited(null); }} style={[styles.lang, lang === k && styles.langOn]}>
              <AppText variant="label" color={lang === k ? colors.onMark : colors.textLo}>{label}</AppText>
            </Pressable>
          ))}
        </View>

        <AppText variant="label" color={colors.textLo} nativeID="enq-msg">{t('enq.message')}</AppText>
        <TextInput value={message} onChangeText={setEdited} multiline aria-labelledby="enq-msg" accessibilityLabel={t('enq.message')}
          style={[styles.input, styles.message, lang === 'ar' && { writingDirection: 'rtl', textAlign: 'right' }]} />

        {channels.length ? (
          <View style={styles.channels}>
            {channels.map((ch) => (
              <View key={ch.id + ch.to} style={styles.channel}>
                <Button full={false} variant={ch === channels[0] ? 'primary' : 'secondary'} icon={ICON[ch.id]} label={t(`enq.via_${ch.id}`)} onPress={() => send(ch)} disabled={record.isPending} />
                {ch.likely ? <AppText variant="caption" color={colors.textMute}>{t('enq.waLikely')}</AppText> : null}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.none}>
            <Icon name="info" size={18} color={colors.textLo} />
            <AppText variant="meta" color={colors.textLo} style={{ flex: 1 }}>{t('enq.noChannel')}</AppText>
          </View>
        )}
        {note ? <AppText variant="meta" color={colors.accent2} role="status">{note}</AppText> : null}
        <AppText variant="caption" color={colors.textMute}>{t('enq.honest')}</AppText>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingBottom: space.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { flexBasis: '47%', flexGrow: 1, gap: 4, minWidth: 0 },
  fieldWide: { flexBasis: '100%' },
  input: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16, color: colors.textHi, backgroundColor: colors.bgElevated, minHeight: 44 },
  inputTall: { minHeight: 72, textAlignVertical: 'top' },
  message: { minHeight: 180, textAlignVertical: 'top', fontSize: 15, lineHeight: 21 },
  langRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  lang: { minHeight: 40, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm },
  langOn: { backgroundColor: colors.mark, borderColor: colors.mark },
  channels: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  channel: { gap: 2 },
  none: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
});
