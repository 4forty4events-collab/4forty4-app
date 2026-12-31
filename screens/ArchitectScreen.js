import React, { useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocation } from '../providers/LocationProvider';
import { VIBES, WHO, budgetPresets } from '../lib/architect/intents';
import { hhmm, LENGTHS, OCCASIONS, STARTS, ymd } from '../lib/architect/day';
import { partOf } from '../lib/time/dayParts';
import { marketNow } from '../lib/live/venueHours';
import { intlLocale } from '../lib/i18n/intl';
import { formatMoney } from '../lib/money';
import { outingParams } from '../lib/architect/outingLink';
import { setOutingNear } from '../lib/architect/outingNear';
import { AppText, colors, space, radius, fonts, TAP } from '../lib/theme';
import { Chip } from '../components/ui/Chip';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { defaultCurrency, placesPool } from '../lib/plans';
import { normalizeVenue } from '../lib/feed';
import { readyCities } from '../lib/places/cities';
import { useLocale } from '../providers/LocaleProvider';

function Stepper({ value, less, more, onLess, onMore, canLess, canMore }) {
  const b = (glyph, label, go, can) => <TouchableOpacity onPress={go} disabled={!can} accessibilityRole="button" accessibilityLabel={label} style={[styles.step, !can && { opacity: 0.35 }]}><AppText variant="heading">{glyph}</AppText></TouchableOpacity>;
  return <View style={styles.stepper}>{b('−', less, onLess, canLess)}<AppText variant="bodySemi" accessibilityLiveRegion="polite" style={styles.stepValue}>{value}</AppText>{b('+', more, onMore, canMore)}</View>;
}

// Outing Architect — the flagship entry. Structured intent (who / vibe / budget /
// when / near me) that the composer turns into a real, sequenced outing. Chips over
// free text so the result is solid even with a still-growing catalog.
export default function ArchitectScreen({ navigation, route }) {
  const { market } = useMarket();
  const { t, language, isRTL } = useLocale();
  const { coords, request } = useLocation();
  const currency = defaultCurrency(market);
  const presets = budgetPresets(market);

  const [say, setSay] = useState(''); const ask = () => { if (say.trim()) navigation.navigate('Search', { q: say.trim() }); };
  // Only cities with enough places to fill a day are offered.
  const [cities, setCities] = useState([]); const [city, setCity] = useState(route?.params?.city ?? 'algiers');
  useEffect(() => { let on = true; if (market === 'DZ') placesPool(market, normalizeVenue).then((p) => { if (on) setCities(readyCities(p.venues).map((c) => c.key)); }).catch(() => {}); return () => { on = false; }; }, [market]);
  const [who, setWho] = useState(null);
  const [vibe, setVibe] = useState('surprise');
  // The day and hour the outing is FOR. Everything is judged then, whatever the time is now.
  const [clock] = useState(() => marketNow(market)); const nowMin = clock.getHours() * 60 + clock.getMinutes(); const toMin = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
  const days = Array.from({ length: 14 }, (_, i) => new Date(clock.getFullYear(), clock.getMonth(), clock.getDate() + i));
  const soon = Math.min(23 * 60 + 30, Math.ceil((nowMin + 30) / 30) * 30); // the next half hour someone could be there
  const [date, setDate] = useState(ymd(clock)); const isToday = date === ymd(clock);
  const [start, setStart] = useState(hhmm(Math.max(soon, toMin(STARTS.morning)))); const [hours, setHours] = useState(5); const [people, setPeople] = useState(2); const [occasion, setOccasion] = useState(null);
  const okStart = (m, d) => m >= 0 && m < 1440 && (d !== ymd(clock) || m >= soon); const part = partOf(new Date(2026, 0, 1, 0, toMin(start)));
  const pickDay = (d) => { setDate(d); if (!okStart(toMin(start), d)) setStart(hhmm(soon)); }; const shift = (n) => { const m = toMin(start) + n; if (okStart(m, date)) setStart(hhmm(m)); };
  const fmt = new Intl.DateTimeFormat(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'short' }); const dayName = (d, i) => (i === 0 ? t('pl.today') : i === 1 ? t('pl.tomorrow') : fmt.format(d));
  // Budget is a free-form estimate; the presets are quick-fills for the same field.
  const [budgetText, setBudgetText] = useState(String(presets[1].value));
  const budgetValue = parseInt(budgetText, 10) || 0;
  const [nearMe, setNearMe] = useState(!!coords); const [walk, setWalk] = useState(false); const [indoor, setIndoor] = useState(false);

  const toggleNear = () => {
    if (!nearMe && !coords) { request?.(); }
    setNearMe((v) => !v);
  };

  const plan = () => {
    // The address carries only the choices; a position never goes into a URL.
    setOutingNear(nearMe && coords ? { lat: coords.lat, lng: coords.lng } : null);
    navigation.navigate('OutingResult', outingParams({
      market, budget: budgetValue, currency, who, vibe, date, start, hours, people: who === 'solo' ? 1 : people, occasion, walk, indoor,
      near: nearMe && coords ? true : null, city: market === 'DZ' && !(nearMe && coords) && city !== 'algiers' ? city : null,
    }));
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={TAP} onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('arch.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading" accessibilityRole="header">{t('arch.title')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          <AppText variant="display" style={styles.heroTitle}>{t('arch.hero')}</AppText>
          <AppText variant="body" color={colors.textLo}>{t('arch.heroSub')}</AppText>
        </View>

        <AppText variant="heading" style={styles.label}>{t('wish.say')}</AppText>
        <View style={styles.budgetInputRow}>
          <TextInput dataSet={{ field: 'big' }} style={[styles.sayInput, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]} value={say} onChangeText={setSay} onSubmitEditing={ask} returnKeyType="search" placeholder={t('wish.sayPh')} placeholderTextColor={colors.textMute} accessibilityLabel={t('wish.say')} />
          <Button full={false} label={t('wish.sayGo')} onPress={ask} disabled={!say.trim()} />
        </View>

        {cities.length > 1 && !(nearMe && coords) ? <><AppText variant="heading" style={styles.label}>{t('pl.where')}</AppText>
          <View style={styles.wrap}>{cities.map((c) => <Chip key={c} label={t(`city.${c}`)} selected={city === c} onPress={() => setCity(c)} />)}</View></> : null}

        <AppText variant="heading" style={styles.label}>{t('pl.day')}</AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {days.map((d, i) => <Chip key={ymd(d)} label={dayName(d, i)} selected={date === ymd(d)} onPress={() => pickDay(ymd(d))} />)}
        </ScrollView>

        <AppText variant="heading" style={styles.label}>{t('pl.start')}</AppText>
        <View style={styles.wrap}>
          {Object.entries(STARTS).filter(([k, v]) => !isToday || toMin(v) >= soon || partOf(clock) === k).map(([k, v]) => (
            <Chip key={k} label={t(`pl.p_${k}`)} selected={part === k} onPress={() => setStart(isToday && toMin(v) < soon ? hhmm(soon) : v)} />
          ))}
        </View>
        <Stepper value={start} less={t('pl.earlier')} more={t('pl.later')} onLess={() => shift(-30)} onMore={() => shift(30)} canLess={okStart(toMin(start) - 30, date)} canMore={okStart(toMin(start) + 30, date)} />

        <AppText variant="heading" style={styles.label}>{t('pl.length')}</AppText>
        <View style={styles.wrap}>{LENGTHS.map((h) => <Chip key={h} label={h === 12 ? t('pl.full') : t('pl.h', { n: h })} selected={hours === h} onPress={() => setHours(h)} />)}</View>

        <AppText variant="heading" style={styles.label}>{t('arch.who')}</AppText>
        <View style={styles.wrap}>
          {WHO.map((w) => (
            <Chip key={w.key} label={t(`arch.w_${w.key}`)} selected={who === w.key} onPress={() => setWho(who === w.key ? null : w.key)} />
          ))}
        </View>

        {who === 'solo' ? null : <Stepper value={t(people === 1 ? 'pl.n1' : 'pl.nN', { n: people })} less={t('pl.fewer')} more={t('pl.more')} onLess={() => setPeople(people - 1)} onMore={() => setPeople(people + 1)} canLess={people > 1} canMore={people < 30} />}

        <AppText variant="heading" style={styles.label}>{t('pl.occasion')}</AppText>
        <View style={styles.wrap}>{OCCASIONS.map((o) => <Chip key={o} label={t(`pl.o_${o}`)} selected={occasion === o} onPress={() => setOccasion(occasion === o ? null : o)} />)}</View>

        <AppText variant="heading" style={styles.label}>{t('arch.vibe')}</AppText>
        <View style={styles.wrap}>
          {VIBES.map((v) => (
            <Chip key={v.key} label={t(`arch.v_${v.key}`)} selected={vibe === v.key} onPress={() => setVibe(v.key)} />
          ))}
        </View>

        <AppText variant="heading" style={styles.label}>{t('arch.budgetLabel', { c: currency })}</AppText>
        <View style={styles.budgetInputRow}>
          <AppText variant="bodySemi" color={colors.textLo}>{currency}</AppText>
          <TextInput dataSet={{ field: 'big' }}
            style={styles.budgetInput}
            value={budgetText}
            onChangeText={(txt) => setBudgetText(txt.replace(/[^0-9]/g, '').slice(0, 7))}
            keyboardType="number-pad"
            placeholder={t('arch.amountPh')}
            placeholderTextColor={colors.textMute}
            accessibilityLabel={t('arch.budgetA11y')}
          />
          <AppText variant="meta" color={colors.textLo} numberOfLines={1} style={{ flexShrink: 0 }}>{t('arch.perPerson')}</AppText>
        </View>
        {people > 1 && who !== 'solo' && budgetValue ? <AppText variant="meta" color={colors.textLo} style={{ marginBottom: space.sm }}>{t('pl.group', { p: formatMoney(budgetValue * people, currency), n: people })}</AppText> : null}
        <View style={styles.wrap}>
          {presets.map((b) => (
            <Chip key={b.value} label={b.label} selected={budgetValue === b.value} onPress={() => setBudgetText(String(b.value))} />
          ))}
        </View>

        <AppText variant="heading" style={styles.label}>{t('pl.limitsQ')}</AppText>
        <View style={[styles.wrap, { marginBottom: space.base }]}>
          <Chip label={t('pl.onFoot')} selected={walk} onPress={() => setWalk(!walk)} />
          <Chip label={t('pl.indoor')} selected={indoor} onPress={() => setIndoor(!indoor)} />
        </View>

        <TouchableOpacity style={[styles.nearRow, nearMe && styles.nearRowOn]} onPress={toggleNear} activeOpacity={0.8} accessibilityRole="switch" aria-checked={nearMe} accessibilityLabel={t('arch.nearMe')}>
          <Icon name="pin" size={18} color={nearMe ? colors.accent2 : colors.textLo} fill={nearMe} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodySemi" color={nearMe ? colors.textHi : colors.textLo}>{t('arch.nearMe')}</AppText>
            <AppText variant="caption" color={colors.textMute}>{coords ? t('arch.nearOn') : t('arch.nearOff')}</AppText>
          </View>
          <View style={[styles.switch, nearMe && styles.switchOn]}><View style={[styles.knob, nearMe && styles.knobOn]} /></View>
        </TouchableOpacity>
      </ScrollView>

      <View style={styles.footer}>
        <Button label={t('arch.go')} onPress={plan} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  body: { paddingHorizontal: space.base, paddingBottom: space.xxl },
  hero: { gap: space.xs, paddingVertical: space.md },
  heroTitle: { marginTop: space.xs },
  label: { marginTop: space.lg, marginBottom: space.sm },
  budgetInputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm, paddingHorizontal: space.base, paddingVertical: 10, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgElevated },
  budgetInput: { flex: 1, minWidth: 0, color: colors.textHi, fontSize: 20, fontFamily: fonts.displaySemi, padding: 0 },
  sayInput: { flex: 1, minWidth: 0, color: colors.textHi, fontSize: 16, fontFamily: fonts.body, paddingVertical: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: space.md, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, stepValue: { minWidth: 96, textAlign: 'center' },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, padding: space.base, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgElevated },
  nearRowOn: { borderColor: colors.accent2 },
  switch: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.line, padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.accent },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  knobOn: { alignSelf: 'flex-end' },
  footer: { padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
