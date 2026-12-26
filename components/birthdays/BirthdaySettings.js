import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TextInput, Pressable, Linking, Platform } from 'react-native';
import { webBase } from '../../lib/share';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { errorText } from '../../lib/i18n/errors';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { useMyBirthday, useSaveMyBirthday, validBirthday } from '../../lib/birthdays';

// Your birthday, as day and month only. Private until you choose "Friends", and friends
// means people you follow who follow you back. Nothing here is shown if the database
// doesn't have the feature yet.
export function BirthdaySettings({ userId, Row, sectionStyle, groupStyle, dividerStyle }) {
  const { t, language } = useLocale();
  const { data } = useMyBirthday(userId);
  const save = useSaveMyBirthday(userId);
  const [day, setDay] = useState('');
  const [month, setMonth] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (data?.available) { setDay(data.day ? String(data.day) : ''); setMonth(data.month ?? null); }
  }, [data?.available, data?.day, data?.month]);
  if (!data?.available) return null;

  const monthNames = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 15).toLocaleDateString(intlLocale(), { month: 'short' }));
  const commit = (m, dText) => {
    setError(null);
    if (!m && !dText) { save.mutate({ month: null, day: null }); return; }
    const d = Number(dText);
    if (!m || !dText) return; // wait for both
    if (!validBirthday(m, d)) { setError(t('bd.badDate')); return; }
    save.mutate({ month: m, day: d }, { onError: (e) => setError(errorText(e, t) || t('bd.couldNotSave')) });
  };
  const has = !!(data.month && data.day);

  return (
    <>
      <AppText variant="heading" style={sectionStyle}>{t('bd.settingsTitle')}</AppText>
      <View style={groupStyle}>
        <View style={styles.block}>
          <AppText variant="bodySemi">{t('bd.yours')}</AppText>
          <AppText variant="meta" color={colors.textLo}>{t('bd.yoursDesc')}</AppText>
          <View style={styles.dateRow}>
            <TextInput
              value={day}
              onChangeText={(v) => setDay(v.replace(/[^0-9]/g, '').slice(0, 2))}
              onBlur={() => commit(month, day)}
              keyboardType="number-pad"
              placeholder={t('bd.dayPh')}
              placeholderTextColor={colors.textMute}
              accessibilityLabel={t('bd.dayA11y')}
              style={styles.dayInput}
            />
            <View style={styles.months} role="radiogroup" aria-label={t('bd.monthA11y')}>
              {monthNames.map((name, i) => {
                const on = month === i + 1;
                return (
                  <Pressable key={i} onPress={() => { setMonth(i + 1); commit(i + 1, day); }} role="radio" aria-checked={on} style={[styles.month, on && styles.monthOn]}>
                    <AppText variant="label" color={on ? colors.onMark : colors.textLo}>{name}</AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
          {error ? <AppText variant="meta" color={colors.danger} role="alert">{error}</AppText> : null}
          {has ? (
            <Pressable onPress={() => { setDay(''); setMonth(null); commit(null, ''); }} accessibilityRole="button" style={styles.clear}>
              <AppText variant="label" color={colors.danger}>{t('bd.remove')}</AppText>
            </Pressable>
          ) : null}
        </View>
        <View style={dividerStyle} />
        <Row label={t('bd.share')} description={has ? t('bd.shareDesc') : t('bd.shareNeedsDate')}
          value={data.shareWith === 'friends'} onValueChange={(v) => has && save.mutate({ shareWith: v ? 'friends' : 'nobody' })} />
        <View style={dividerStyle} />
        <Row label={t('bd.remind')} description={t('bd.remindDesc')} value={data.remind} onValueChange={(v) => save.mutate({ remind: v })} />
      </View>
      <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`${Platform.OS === 'web' ? '' : webBase()}/privacy?lang=${language}`)} style={styles.clear}>
        <AppText variant="label" color={colors.accent2}>{t('bd.privacyLink')}</AppText>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  block: { paddingVertical: 14, gap: 4 },
  dateRow: { gap: space.sm, marginTop: space.sm },
  dayInput: { width: 84, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12, fontFamily: fonts.body, fontSize: 16, color: colors.textHi, backgroundColor: colors.bgElevated },
  months: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  month: { minWidth: 56, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm },
  monthOn: { backgroundColor: colors.mark, borderColor: colors.mark },
  clear: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
