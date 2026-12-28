import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { leave } from '../lib/leave';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useDailyPulse } from '../lib/discovery/hooks/useDailyPulse';
import { choices, EMPTY, filterExcursions, optionsFor } from '../lib/events/excursions';
import { eventDateParts } from '../lib/events/status';
import { intlLocale } from '../lib/i18n/intl';
import { formatMoney } from '../lib/money';
import { AppText, colors, space, useLayout } from '../lib/theme';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { Spinner } from '../components/ui/Spinner';
import { EventStories } from '../components/events/EventStory';
import { turns } from '../lib/events/scenes';
import { OpenOutings } from '../components/coordination/OpenOutings';

// Outings somebody organises: agencies' and clubs' trips by date, then outings people on
// Purday have opened to others. A filter offers only choices that lead to something.
export default function ExcursionsScreen({ navigation, route }) {
  const { market } = useMarket(); const { session } = useSession(); const { t, language } = useLocale(); const { gutter, isDesktop } = useLayout();
  const { events, loading, error, reload } = useDailyPulse(market); const [f, setF] = useState(() => ({ ...EMPTY, organiser: route.params?.organiser ?? null })); const [more, setMore] = useState(false);
  const [now, setNow] = useState(() => Date.now()); useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60e3); return () => clearInterval(id); }, []);
  const all = useMemo(() => filterExcursions(events, EMPTY, now), [events, now]); const shown = useMemo(() => filterExcursions(events, f, now), [events, f, now]); const c = useMemo(() => choices(events, now), [events, now]);
  const cur = market === 'ZW' ? 'USD' : 'DZD';
  const groups = [
    ['when', ['weekend', '7', '30'], (v) => t(`exc.w_${v}`)], ['length', ['day', 'more'], (v) => t(`exc.l_${v}`)], ['place', c.place, (v) => (v === 'Algiers' ? t('pp.cityDZ') : v)], ['activity', c.activity, (v) => t(`exc.a_${v}`)],
    ['difficulty', ['easy', 'moderate', 'hard'], (v) => t(`exc.d_${v}`)], ['budget', market === 'ZW' ? [25, 50, 100] : [2000, 5000, 10000, 30000], (v) => t('exc.under', { p: formatMoney(v, cur) })],
    ['distance', [5, 10, 20], (v) => t('exc.upKm', { n: v })], ['organiser', c.organiser, (v) => c.names.get(v)],
  ].map(([key, values, label]) => ({ key, label, options: optionsFor(events, f, key, values, now) })).filter((g) => g.options.length > 1 || f[g.key] !== EMPTY[g.key]);
  const row = (g) => (
    <View key={g.key} style={styles.group}>
      <AppText variant="meta" color={colors.textLo} style={{ paddingHorizontal: gutter }}>{t(`exc.f_${g.key}`)}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingHorizontal: gutter }]}>
        {g.options.map((o) => <Chip key={o.value} label={g.label(o.value)} selected={f[g.key] === o.value} onPress={() => setF({ ...f, [g.key]: f[g.key] === o.value ? EMPTY[g.key] : o.value })} />)}
      </ScrollView>
    </View>
  );
  const set = Object.keys(EMPTY).filter((k) => f[k] !== EMPTY[k]).length; const first = groups.slice(0, 2); const rest = groups.slice(2); const pad = { paddingHorizontal: gutter };
  const days = []; const turn = turns(shown); // one count for the whole page: a photo is not shown again the next day
  for (const e of shown) { const p = eventDateParts(e.startTime, e.market, intlLocale(language)); const key = Date.parse(e.startTime) <= now ? 'now' : p.key; if (days.at(-1)?.key !== key) days.push({ key, title: key === 'now' ? t('ev.onNow') : p.long, items: [] }); days.at(-1).items.push(e); }
  const list = days.map((d) => <View key={d.key}><AppText variant="heading" accessibilityRole="header" style={styles.day}>{d.title}</AppText><EventStories events={d.items} turn={turn} now={now} onOpen={(e) => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} /></View>);
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('exc.title')} onBack={() => leave(navigation)} />
      <ScrollView contentContainerStyle={styles.list}>
        <View style={pad}><AppText variant="display" accessibilityRole="header">{t('exc.head')}</AppText><AppText variant="body" color={colors.textLo} style={styles.lead}>{t('exc.lead')}</AppText></View>
        {all.length > 1 ? <>{first.map(row)}{more || rest.some((g) => f[g.key] !== EMPTY[g.key]) ? rest.map(row) : null}
          <View style={[styles.line, pad]}>
            {rest.length ? <Button full={false} variant="ghost" style={styles.flush} label={t(more ? 'exc.fewer' : 'exc.more')} onPress={() => setMore(!more)} /> : null}
            {all.some((e) => e.status === 'sold_out' || e.status === 'cancelled' || e.status === 'postponed') ? <Chip label={t('exc.openOnly')} selected={f.open} onPress={() => setF({ ...f, open: !f.open })} /> : null}
            {set ? <Button full={false} variant="ghost" label={t('exc.clear')} onPress={() => setF(EMPTY)} /> : null}
          </View></> : null}
        <View style={pad}>
          {all.length ? <AppText variant="meta" color={colors.textLo} accessibilityLiveRegion="polite">{t(shown.length === 1 ? 'exc.count1' : 'exc.count', { n: shown.length })}</AppText> : null}
          {list}
          {loading ? <Spinner color={colors.accent} style={{ marginTop: space.xxl }} /> : shown.length ? null : (
            <View style={styles.empty}><AppText variant="title">{t(error ? 'ev.errTitle' : all.length ? 'exc.noneF' : 'exc.none')}</AppText><AppText variant="body" color={colors.textLo}>{t(error ? 'ev.errBody' : all.length ? 'exc.noneFB' : 'exc.noneB')}</AppText>
              <Button full={false} variant="secondary" label={t(error ? 'shop.retry' : all.length ? 'exc.clear' : 'ev.whoA')} onPress={error ? reload : all.length ? () => setF(EMPTY) : () => navigation.navigate('Organisers', { group: 'trips' })} /></View>
          )}
          <OpenOutings navigation={navigation} market={market} userId={session?.user?.id ?? null} hideJoined title={t('exc.people')} style={{ marginTop: space.xxl }} />
          {all.length ? <View style={styles.empty}><AppText variant="heading">{t('ev.whoT')}</AppText><AppText variant="body" color={colors.textLo}>{t('exc.check')}</AppText><Button full={false} variant="secondary" label={t('ev.whoA')} onPress={() => navigation.navigate('Organisers', { group: 'trips' })} /></View> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, list: { width: '100%', maxWidth: 1080, alignSelf: 'center', paddingBottom: space.huge * 2 }, lead: { marginTop: space.xs, marginBottom: space.base, maxWidth: 620 },
  group: { gap: 6, marginBottom: space.md }, chips: { gap: space.sm }, line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, marginBottom: space.md }, flush: { paddingHorizontal: 0 },
  day: { marginTop: space.xl, paddingBottom: space.sm, borderBottomWidth: 2, borderBottomColor: colors.textHi }, empty: { gap: space.sm, alignItems: 'flex-start', paddingTop: space.xl, maxWidth: 560 },
});
