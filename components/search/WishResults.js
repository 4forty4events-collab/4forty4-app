// The answer to a sentence. It shows what was understood (each part can be taken away), says what
// nobody can check for these places, proposes a timed programme when several things were asked, then
// lists the places with the fact that put each one there.
import React from 'react';
import { View, FlatList, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout, columnsFor, CONTENT_MAX } from '../../lib/theme';
import { CATEGORY_COLORS } from '../../lib/categories';
import { clockAt, walkMins } from '../../lib/moment/moment';
import { hhmm } from '../../lib/architect/day';
import { formatMoney } from '../../lib/money';
import { defaultCurrency } from '../../lib/plans';
import { outingParams } from '../../lib/architect/outingLink';
import { AREAS, areaName } from '../../lib/search/areaList';
import { intlLocale } from '../../lib/i18n/intl';
import { happens } from '../../lib/search/useWish';
import { stationName } from '../../lib/travel/stations';
import { useLocale } from '../../providers/LocaleProvider';
import { EventRow } from '../events/EventRow';
import { Button } from '../ui/Button';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';

const PART_WORDS = ['morning', 'afternoon', 'evening', 'tonight'];
const dayOf = (date, language) => new Intl.DateTimeFormat(intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

export function wishChips(u, { t, language, market, area }) {
  const out = u.wants.map((w) => [`want:${w}`, t(`wish.w_${w}`)]); const add = (k, label) => out.push([k, label]);
  if (u.dated) add('dated', t(`wish.d_${u.dated.kind}`)); u.avoid.forEach((w) => add(`avoid:${w}`, t('wish.no', { x: t(`wish.w_${w}`) })));
  if (u.city) add('city', t(`city.${u.city}`)); if (u.area) add('area', [areaName(area, language), u.altArea ? areaName(AREAS[market]?.find((a) => a.key === u.altArea), language) : null].filter(Boolean).join(' / ')); else if (u.place) add('place', u.place); if (u.notArea) add('notArea', t('wish.notIn', { x: areaName(area, language) })); if (u.near) add('near', t('wish.near'));
  if (u.date) add('date', u.weekend ? t('wish.weekend') : dayOf(u.date, language)); if (u.start) add('start', u.partHour && PART_WORDS.includes(u.part) ? t(`pl.p_${u.part}`) : t('wish.at', { time: u.start })); // an hour nobody said is not shown as theirs
  if (u.open) add('open', t('places.open'));
  if (u.who) add('who', t(`arch.w_${u.who}`)); if (u.people > 1) add('people', t('pl.nN', { n: u.people })); if (u.occasion) add('occasion', t(`pl.o_${u.occasion}`));
  u.moods?.filter((m) => m !== 'quiet').forEach((m) => add(`mood:${m}`, t(`wish.m_${m}`))); if (u.unknown.includes('quiet')) add('mood:quiet', t('wish.m_quiet')); if (u.setting) add('setting', t(`wish.s_${u.setting}`)); if (u.transport) add('transport', t(`wish.t_${u.transport}`));
  if (u.free) add('free', t('wish.free')); else if (u.budget != null) add('budget', t('wish.under', { p: formatMoney(u.budget, defaultCurrency(market)) })); else if (u.cheap) add('cheap', t('wish.cheap')); return out;
}
// The same wish with one part taken away.
export function without(u, keys) {
  if (!u || !keys.size) return u; const v = { ...u }; for (const k of keys) { const [a, b] = k.split(':'); if (a === 'want') { v.wants = v.wants.filter((w) => w !== b); v.steps = v.steps.map((s) => s.filter((w) => w !== b)).filter((s) => s.length); v.one = v.one?.filter((w) => w !== b); } else if (a === 'avoid') v.avoid = v.avoid.filter((w) => w !== b); else if (a === 'mood') { v.moods = v.moods.filter((x) => x !== b); if (b === 'quiet') v.unknown = v.unknown.filter((x) => x !== 'quiet'); } else if (a === 'area') { v.area = null; v.altArea = null; } else if (a === 'date') { v.date = null; v.weekend = false; } else if (a === 'start') { v.start = null; v.part = null; v.meal = null; } else v[a] = typeof v[a] === 'boolean' ? false : null; }
  if (v.steps.length < 2) v.steps = []; if (!v.one?.length) v.one = null; return v;
}

function Plan({ plan, u, market, onOpen, onPressItem }) {
  const { t, language } = useLocale(); const { isDesktop } = useLayout(); const L = plan.laid; const total = L.cost;
  return (
    <View style={styles.plan}>
      <AppText variant="title" accessibilityRole="header">{t(plan.idea ? 'wish.planIdea' : 'wish.plan')}</AppText>
      <AppText variant="body" color={colors.textLo}>{`${dayOf(plan.date, language)}, ${hhmm(L.stops[0].arrive)}–${hhmm(L.stops.at(-1).leave)}`}{plan.moved ? ` · ${t('wish.moved')}` : ''}</AppText>
      <View style={[styles.stops, isDesktop && styles.stopsDesk]}>
        {L.stops.map((s, i) => (
          <Pressable key={s.item.id} onPress={() => onPressItem(s.item)} accessibilityRole="link" style={({ pressed }) => [styles.stop, isDesktop && styles.stopDesk, pressed && { opacity: 0.8 }]}>
            <CoverImage uri={s.item.imageUrl} style={isDesktop ? styles.stopImgDesk : styles.stopImg} fallbackColor={CATEGORY_COLORS[s.item.category] ?? CATEGORY_COLORS.other} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="label" color={colors.accent2}>{`${hhmm(s.arrive)} · ${plan.stops[i].want ? t(`wish.w_${plan.stops[i].want}`) : t(`oc.r_${s.role === 'meal' ? (s.arrive < 16 * 60 ? 'lunch' : 'dinner') : s.role}`)}`}</AppText>
              <AppText variant="heading" numberOfLines={2}>{s.item.title}</AppText>
              <AppText variant="meta" color={colors.textLo}>{[s.travel ? t(s.travel.how === 'walk' ? 'now.walk' : 'wish.ride', { n: s.travel.mins }) : null, t(s.open.state === 'open' ? 'wish.openThen' : s.open.air ? 'dp.air' : 'dp.hours')].filter(Boolean).join(' · ')}</AppText>
            </View>
          </Pressable>
        ))}
      </View>
      {plan.spec && plan.relaxed?.includes('area') ? <AppText variant="meta" color={colors.textLo}>{t('wish.planWider')}</AppText> : null}
      {total?.unknown || u.budget != null ? <AppText variant="meta" color={colors.textLo}>{t('wish.planPrice')}</AppText> : null}
      <Button full={false} label={t('wish.openPlan')} onPress={() => onOpen(outingParams({ city: plan.city, vibe: plan.spec?.vibe ?? 'surprise', walk: plan.spec?.walk, indoor: plan.spec?.indoor, stay: plan.spec ? L.stops.map((s) => s.leave - s.arrive) : undefined, market, currency: defaultCurrency(market), budget: u.budget ?? 2500, date: plan.date, start: hhmm(plan.start), at: plan.stops.map((s) => s.arrive), hours: L.stops.at(-1).leave - L.stops[0].arrive > 300 ? 8 : 5, people: u.people ?? (u.who === 'date' ? 2 : 1), who: plan.spec ? plan.spec.who : u.who, occasion: plan.spec ? plan.spec.occasion : u.occasion === 'visitors' ? null : u.occasion }, plan.stops.map((s) => s.item)))} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function Place({ x, width, onPress, now }) {
  const { t, language } = useLocale(); const p = x.item;
  const why = x.why.filter((w) => w.from !== 'category').map((w) => t(`wish.f_${w.from}`, { x: t(`wish.w_${w.want}`) }));
  if (x.stop) why.push(t(`travel.near_${x.stop.kind}`, { x: stationName(x.stop, language), n: walkMins(x.stop.distM) }));
  const far = x.distM == null ? null : x.distM <= 2500 ? t('now.walk', { n: walkMins(x.distM) }) : t('dp.km', { n: (x.distM / 1000).toLocaleString(language, { maximumFractionDigits: 1 }) });
  const open = x.open.skip ? null : x.open.state === 'open' ? (now ? (x.open.closesInMins == null ? t('now.openAllDay') : t('now.openUntil', { time: clockAt(now, x.open.closesInMins) })) : t('wish.openThen')) : x.open.state === 'closed' ? t('wish.closedNow') : t(x.open.air ? 'dp.air' : 'dp.hours');
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ pressed }) => [width ? { width } : styles.row, pressed && { opacity: 0.85 }]}>
      <CoverImage uri={p.imageUrl} label={t(`now.c_${p.category}`)} style={width ? styles.img : styles.thumb} fallbackColor={CATEGORY_COLORS[p.category] ?? CATEGORY_COLORS.other} />
      <View style={[styles.words, !width && { flex: 1, minWidth: 0 }]}>
        <AppText variant="heading" numberOfLines={2}>{p.title}</AppText>
        <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{[t(`now.c_${p.category}`), p.rating && p.reviewCount ? `★ ${Number(p.rating).toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} (${p.reviewCount.toLocaleString(language)})` : null, x.price.amount ? t('wish.meal', { p: formatMoney(x.price.amount, defaultCurrency(p.market)) }) : null].filter(Boolean).join(' · ')}</AppText>
        {why.length ? <AppText variant="meta" color={colors.textHi} numberOfLines={2}>{[...new Set(why)].join(' · ')}</AppText> : null}
        <AppText variant="meta" color={x.open.state === 'open' ? colors.success : colors.textLo} numberOfLines={2}>{[open, far].filter(Boolean).join(' · ')}</AppText>
      </View>
    </Pressable>
  );
}

export function WishResults({ u, chips, state, market, now, coords, onDrop, onToggle, onExact, onLocate, onPressItem, navigation }) {
  const { t } = useLocale(); const { isDesktop, contentW, gutter } = useLayout(); const { found, dated, plan, isLoading, isError, retry } = state;
  const side = isDesktop ? gutter + Math.max(0, (contentW - CONTENT_MAX) / 2) : space.base; const inner = contentW - side * 2; const cols = isDesktop ? columnsFor(inner, 250, 20, 5) : 1; const w = cols > 1 ? Math.floor((inner - 20 * (cols - 1)) / cols) : null;
  const places = found?.items ?? []; const wantsPlaces = u.wants.length || !u.dated; const forNow = !found?.asked;
  const notes = found && wantsPlaces ? [...found.relaxed.filter((k) => k !== 'extra' || !u.steps.length).map((k) => t(`wish.r_${k}`)), u.unknown.length ? t('wish.cant', { x: u.unknown.map((k) => t(`wish.u_${k}`)).join(t('wish.sep')) }) : null, u.moods?.some((m) => m !== 'quiet') ? t('wish.moodNote') : null, found.noPrice ? t('wish.noPrice', { n: found.noPrice, m: places.length }) : null, u.rest.length ? t('wish.rest', { x: u.rest.join(' ') }) : null].filter(Boolean) : [];
  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.lg, paddingHorizontal: cols > 1 ? side : 0 }}>
      <View style={styles.chips} accessibilityLabel={t('wish.understood')}>
        {chips.map(([k, label]) => (
          <Pressable key={k} onPress={() => onDrop(k)} accessibilityRole="button" accessibilityLabel={t('wish.remove', { x: label })} style={({ pressed, hovered }) => [styles.chip, (pressed || hovered) && { borderColor: colors.accent }]}>
            <AppText variant="label" color={colors.textHi}>{label}</AppText><Icon name="close" size={12} color={colors.textLo} />
          </Pressable>
        ))}
        {[['open', t('places.open')], ['near', t('wish.near')], ['free', t('wish.free')]].filter(([k]) => !u[k] && !(k === 'open' && (u.start || u.date)) && !(k === 'near' && (u.area || u.place || u.city))).map(([k, label]) => (
          <Pressable key={k} onPress={() => { if (k === 'near' && !coords) onLocate(); onToggle(k); }} accessibilityRole="button" style={[styles.chip, styles.more]}><AppText variant="label" color={colors.accent2}>{`+ ${label}`}</AppText></Pressable>
        ))}
      </View>
      {found?.needsPlace ? <Pressable onPress={onLocate} accessibilityRole="button" style={styles.link}><AppText variant="label" color={colors.accent2}>{`${t('srch.nearNeedsLoc')} ${t('srch.useLocation')}`}</AppText></Pressable> : null}
      {notes.length ? <View style={{ gap: 4 }}>{notes.map((n) => <AppText key={n} variant="body" color={colors.textHi}>{n}</AppText>)}</View> : null}
      {plan?.laid ? (plan.days ?? [plan]).map((p) => <Plan key={p.date} plan={p} u={u} market={market} onPressItem={onPressItem} onOpen={(x) => navigation.navigate('OutingResult', x)} />) : plan && !plan.idea ? <AppText variant="body">{plan.missing?.length ? t('wish.noStep', { x: plan.missing.map((k) => t(`wish.w_${k}`)).join(t('wish.sep')) }) : t('wish.noPlan')}</AppText> : null}
      {dated && (u.dated || dated.length) ? (
        <View>
          <AppText variant="title" accessibilityRole="header">{t(`wish.d_${happens(u).kind}`)}</AppText>
          {dated.slice(0, 12).map((e) => <EventRow key={e.id} event={e} onPress={() => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} />)}
          {dated.length ? null : <AppText variant="body" color={colors.textLo}>{t(u.date ? 'wish.noneDatedDay' : 'wish.noneDated')}</AppText>}
          <Pressable onPress={() => navigation.navigate('DailyPulse')} accessibilityRole="link" style={styles.link}><AppText variant="label" color={colors.accent2}>{t('wish.allEvents')}</AppText></Pressable>
        </View>
      ) : null}
      {places.length && wantsPlaces ? <View><AppText variant="title" accessibilityRole="header">{t(found.total === 1 ? 'wish.n1' : 'wish.nN', { n: found.total })}</AppText>{found.total > places.length ? <AppText variant="meta" color={colors.textLo}>{t('wish.firstN', { n: places.length })}</AppText> : null}{found.noHours ? <AppText variant="meta" color={colors.textLo}>{t('wish.noHours', { n: found.noHours, m: places.length })}</AppText> : null}</View> : null}
    </View>
  );
  const empty = isLoading ? <Spinner size="large" color={colors.accent} style={{ marginVertical: space.xxl }} /> : isError ? <View style={styles.empty}><AppText variant="body">{t('near.loadFail')}</AppText><Button full={false} variant="secondary" label={t('err.retry')} onPress={() => retry()} /></View> : wantsPlaces ? <AppText variant="body" style={styles.empty}>{t('wish.none')}</AppText> : null;
  const footer = <Pressable onPress={onExact} accessibilityRole="button" style={[styles.link, { paddingHorizontal: cols > 1 ? side : 0, marginTop: space.lg }]}><AppText variant="label" color={colors.accent2}>{t('wish.exact')}</AppText></Pressable>;
  return (
    <FlatList key={`w${cols}`} style={{ flex: 1 }} numColumns={cols} data={wantsPlaces ? places : []} keyExtractor={(x) => x.item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: cols > 1 ? 0 : side, paddingTop: space.sm, paddingBottom: space.xxl }} columnWrapperStyle={cols > 1 ? { gap: 20, paddingHorizontal: side, marginBottom: space.xl } : undefined}
      ListHeaderComponent={header} ListEmptyComponent={empty} ListFooterComponent={footer} renderItem={({ item: x }) => <Place x={x} width={w} now={forNow ? now : null} onPress={() => onPressItem(x.item)} />} />
  );
}
const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, chip: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm }, more: { borderColor: colors.line, borderStyle: 'dashed' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, empty: { gap: space.base, alignItems: 'flex-start', paddingVertical: space.xl },
  plan: { gap: space.md, paddingVertical: space.lg, borderTopWidth: 2, borderTopColor: colors.accent, borderBottomWidth: 1, borderBottomColor: colors.line }, stops: { gap: space.md }, stopsDesk: { flexDirection: 'row', gap: space.lg },
  stop: { flexDirection: 'row', gap: space.md, alignItems: 'center' }, stopDesk: { flex: 1, flexDirection: 'column', alignItems: 'stretch', maxWidth: 340 }, stopImg: { width: 84, height: 84, borderRadius: radius.sm }, stopImgDesk: { width: '100%', height: 170, borderRadius: radius.sm },
  row: { flexDirection: 'row', gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line }, thumb: { width: 96, height: 96, borderRadius: radius.sm }, img: { width: '100%', aspectRatio: 1.45, borderRadius: radius.sm }, words: { gap: 3, paddingTop: 2 },
});
