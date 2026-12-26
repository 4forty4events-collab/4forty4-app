import React from 'react';
import { View, Pressable, StyleSheet, Linking } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { notStated, standing } from '../../lib/events/excursions';
import { intlLocale } from '../../lib/i18n/intl';
import { eventDateParts } from '../../lib/events/status';

const isoTime = (t) => (/^\d\d:\d\d$/.test(t ?? '') ? t : null);
// An organised outing's facts as its organiser gave them, then what they didn't say. Nothing
// here is worked out by Purday, so nothing is marked as an estimate.
export function TripFacts({ item, style }) {
  const { t, language } = useLocale(); const x = item.trip ?? {}; const list = (a) => a.join(language === 'ar' ? '، ' : ', ');
  const rows = [
    x.departure_place || x.departure_time ? ['leave', [x.departure_place, isoTime(x.departure_time)].filter(Boolean).join(' · ')] : null,
    x.return_time || x.return_place ? ['back', [isoTime(x.return_time), x.return_place].filter(Boolean).join(' · ')] : null,
    x.activities?.length ? ['doing', list(x.activities.map((a) => t(`exc.a_${a}`)))] : null, x.circuit ? ['route', x.circuit] : null,
    x.distance_km ? ['distance', t(x.distance_both_ways ? 'exc.kmBoth' : 'exc.km', { n: x.distance_km })] : null,
    x.difficulty ? ['level', [t(`exc.d_${x.difficulty}`), x.difficulty_said].filter(Boolean).join(' · ')] : null, x.transport === 'bus' ? ['transport', t('exc.bus')] : null,
    x.included?.length ? ['included', list(x.included)] : null, x.excluded?.length ? ['excluded', list(x.excluded)] : null, x.bring?.length ? ['bring', list(x.bring)] : null,
    x.capacity ? ['places', t('exc.upTo', { n: x.capacity })] : null, x.booking?.length ? ['booking', list(x.booking.map((b) => t(`exc.b_${b}`)))] : null,
  ].filter(Boolean);
  const gone = notStated(item); const how = standing(item);
  return (
    <View style={[styles.wrap, style]}>
      <AppText variant="heading" accessibilityRole="header">{t('exc.facts')}</AppText>
      {rows.map(([k, v]) => <View key={k} style={styles.row}><AppText variant="meta" color={colors.textLo} style={styles.k}>{t(`exc.r_${k}`)}</AppText><AppText variant="body" style={styles.v}>{v}</AppText></View>)}
      {gone.length ? <View style={styles.row}><AppText variant="meta" color={colors.textLo} style={styles.k}>{t('exc.missing')}</AppText><AppText variant="body" style={styles.v}>{list(gone.map((g) => t(`exc.m_${g}`)))}. {t('exc.ask')}</AppText></View> : null}
      <AppText variant="meta" color={colors.textLo} style={styles.how}>{t(`exc.s_${how}`, { date: item.postedAt ? eventDateParts(item.postedAt, item.market, intlLocale(language)).long : '' })}</AppText>
      {item.trip?.phones?.length ? <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`tel:${x.phones[0].replace(/[^\d+]/g, '')}`).catch(() => {})} style={styles.call}><AppText variant="label" color={colors.accent2}>{t('exc.call', { n: x.phones[0] })}</AppText></Pressable> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { marginTop: space.xl }, row: { flexDirection: 'row', gap: space.base, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 0 },
  k: { width: 112 }, v: { flex: 1, minWidth: 0 }, how: { paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.line }, call: { minHeight: 44, justifyContent: 'center' },
});
