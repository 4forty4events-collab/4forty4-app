import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, TouchableOpacity, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText } from '../lib/i18n/errors';
import { useSession } from '../providers/SessionProvider';
import { normalizeVenue, normalizeEvent } from '../lib/feed';
import { composeOuting, restoreOuting } from '../lib/plans';
import { atMin, hhmm, ymd } from '../lib/architect/day';
import { isDark } from '../lib/time/dayParts';
import { intlLocale } from '../lib/i18n/intl';
import { formatMoney } from '../lib/money';
import { specFromParams, decodeStops, encodeStops, outingParams } from '../lib/architect/outingLink';
import { getOutingNear } from '../lib/architect/outingNear';
import { outingTitle } from '../lib/architect/intents';
import { createGroupTrip, addTripItems, setTripBudget } from '../lib/coordination/coordinationRepository';
import { useTaste } from '../lib/taste/useTaste';
import { notePlanned, plannedLately } from '../lib/experience/memory';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { CoverImage } from '../components/ui/CoverImage';
import { CATEGORY_COLORS } from '../lib/categories';
import { shareContent } from '../lib/share';
import { useLocale } from '../providers/LocaleProvider';
import { catText, durationText } from '../components/moment/RouteTimeline';

const costText = (c, cur, t) => (c.amount == null ? t('pl.c_unknown') : c.kind === 'free' ? t('pl.c_free') : t(`pl.c_${c.kind}`, { p: formatMoney(c.amount, cur) }));

// One stop: when you get there, whether it is open then, and how well its price is known.
// Stops after dark sit on the night ground.
function StopRow({ s, date, currency, onPress }) {
  const { t, language } = useLocale(); const item = s.item; const night = isDark(atMin(date, s.arrive)); const fg = night ? colors.onPhoto : colors.textHi; const lo = night ? colors.onPhotoLo : colors.textLo;
  const open = s.open.state === 'open' ? (s.open.closes ? t('pl.openTill', { time: s.open.closes }) : t('pl.openThen')) : t(s.open.state === 'closed' ? 'pl.closed' : s.open.air ? 'dp.air' : 'pl.noHours');
  const why = s.why ? s.why.filter((w) => w.how !== 'kind').slice(0, 2).map((w) => t(`oc.w_${w.k}`)) : s.reasons.slice(0, 2).map((r) => t(`dp.w_${r}`)); const role = !s.role ? null : s.role === 'meal' ? (s.arrive < 16 * 60 ? 'lunch' : 'dinner') : s.role; const sep = language === 'ar' ? '، ' : ', ';
  return (
    <>
      {s.travel ? <AppText variant="meta" color={colors.textLo} style={styles.trip}>{t(`pl.${s.travel.how}`, { n: s.travel.mins })}</AppText> : null}
      <Pressable style={[styles.stop, night && styles.stopNight]} onPress={onPress} accessibilityRole="button">
        <View style={styles.time}><AppText variant="heading" color={night ? colors.mark : colors.accent}>{hhmm(s.arrive)}</AppText></View>
        <View style={styles.stopBody}>
          {role ? <AppText variant="meta" color={night ? colors.mark : colors.accent}>{t(`oc.r_${role}`)}</AppText> : null}
          <AppText variant="heading" color={fg}>{item.title}</AppText>
          <AppText variant="meta" color={lo}>{[catText(item.category, t), ...why, t('pl.stay', { d: durationText(s.leave - s.arrive, t) })].join(' · ')}</AppText>
          <AppText variant="meta" color={s.open.state === 'closed' ? colors.danger : lo}>{open}</AppText>
          <AppText variant="meta" color={lo}>{costText(s.cost, currency, t)}</AppText>
          {s.meal ? <AppText variant="meta" color={lo}>{t('pl.dish', { items: s.meal.items.map((d) => d.name).filter(Boolean).join(sep) })}</AppText> : null}
        </View>
        {item.imageUrl ? <CoverImage uri={item.imageUrl} style={styles.stopImg} fallbackColor={CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other} /> : null}
      </Pressable>
    </>
  );
}

// The composed outing — sequenced real stops, budget total, reshuffle / save / share.
// Reshuffle remembers every place shown in this session and asks for different ones; when a
// kind of place has run out, the screen says so rather than passing repeats off as new.
export default function OutingResultScreen({ route, navigation }) {
  const { session } = useSession();
  const { t, isRTL, language } = useLocale();
  // Everything comes from the address (see lib/architect/outingLink): a refresh or a shared
  // link rebuilds the same request, and `stops` reopens the same composed outing.
  const p = route.params ?? {};
  // The address takes on the day and hour a plan was really made for; that is not a new request.
  const made = useRef(null); const last = useRef(null);
  const spec = useMemo(() => {
    if (last.current && made.current && p.d === made.current.d && p.t === made.current.t && p.h === made.current.h && p.vibe === made.current.vibe && p.budget === made.current.budget && last.current.lang === language) return last.current.spec;
    const sp = specFromParams(p, { near: getOutingNear() });
    const title = sp.occasion && sp.occasion !== 'visitors' ? t(`pl.o_${sp.occasion}`) : language === 'en' ? outingTitle(sp.who, sp.vibe) : t('arch.titleTpl', { vibe: t(`arch.tv_${sp.vibe}`), who: t(`arch.tw_${sp.who ?? 'none'}`) }).trim();
    last.current = { spec: { ...sp, title }, lang: language }; return last.current.spec;
  }, [p.vibe, p.budget, p.when, p.who, p.cur, p.m, p.near, p.d, p.t, p.h, p.n, p.occ, p.city, p.walk, p.in, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const initialStops = useRef(decodeStops(p.stops));
  const userId = session?.user?.id ?? null;

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const { enabled: personal } = useTaste(); const lately = useRef(null); const seen = useRef(new Set()); const round = useRef(0);
  const compose = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let r;
      if (initialStops.current.length) {
        // Opened from a link or refreshed: show exactly those stops.
        r = await restoreOuting({ ...spec, stops: initialStops.current }, normalizeVenue, normalizeEvent);
        initialStops.current = [];
        if (!r.picked.length) { setError(t('arch.linkGone')); setResult(null); return; }
      } else {
        const today = ymd(new Date()); lately.current ??= personal ? await plannedLately(today) : new Set(); // read once, so trying again is judged the same way
        r = await composeOuting(spec, normalizeVenue, normalizeEvent, { exclude: seen.current, stale: lately.current, round: round.current }); if (personal) notePlanned(r.picked.map((x) => x.id), today);
        round.current += 1; made.current = outingParams({ ...spec, ...r.req, at: r.stops.map((x) => x.arrive), stay: r.stops.map((x) => x.leave - x.arrive) }, r.picked); if (r.picked.length) navigation.setParams(made.current);
      }
      r.picked.forEach((x) => seen.current.add(`${x.kind}-${x.id}`));
      setResult(r);
    } catch (e) {
      setError(errorText(e, t) || t('arch.buildErr'));
    } finally {
      setLoading(false);
    }
  }, [spec]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { compose(); }, [compose]);

  const picks = result?.picked ?? []; const stops = result?.stops ?? []; const req = result?.req; const cost = result?.cost; const cur = spec.currency; const sep = language === 'ar' ? '، ' : ', ';
  const few = (names) => (names.length > 4 ? [...names.slice(0, 3), `+${names.length - 3}`] : names).join(sep);
  const limitText = (l) => t(`pl.l_${l.k}`, { ...l, names: l.names ? few(l.names) : '', p: l.by ? formatMoney(l.by, cur) : '' });
  const dayText = req ? atMin(req.date, 720).toLocaleDateString(intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long' }) : '';

  const onSave = async () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (!picks.length) return;
    setSaving(true);
    try {
      // Saved as a real outing (not a legacy budget plan): the same workspace where friends
      // can join, vote, chat and split costs. Stops keep the composed order; per-stop costs
      // come from each listing's own price in the workspace, and the chosen budget is set.
      const trip = await createGroupTrip({ title: spec.title || t('arch.myOuting'), market: spec.market, startDate: req.past ? null : req.date, endDate: null });
      // Each stop keeps its hour; one after midnight belongs to the next day.
      await addTripItems(trip.id, stops.map((s, i) => ({ target: { type: s.item.kind === 'event' ? 'event' : 'venue', id: s.item.id }, sortOrder: i, ...(req.past ? {} : { dayDate: ymd(atMin(req.date, s.arrive)), startTime: hhmm(s.arrive), durationMins: s.leave - s.arrive }) })), userId);
      if (spec.budget > 0) await setTripBudget(trip.id, spec.budget, spec.currency).catch(() => {});
      navigation.navigate('TripWorkspace', { tripId: trip.id, title: trip.title, myRole: 'owner', justCreated: true });
    } catch (e) {
      Alert.alert(t('arch.saveErr'), errorText(e, t));
    } finally {
      setSaving(false);
    }
  };

  const onShare = () => {
    if (!picks.length) return;
    const lines = stops.map((x) => `${hhmm(x.arrive)} ${x.item.title}`).join('\n');
    const money = cost.perPerson ? t('pl.total', { p: formatMoney(cost.perPerson, cur) }) : t('pl.none');
    // The link reopens these stops; it never includes a position.
    const url = `https://purday.app/outing?${new URLSearchParams(outingParams({ ...spec, ...req, near: null, at: stops.map((x) => x.arrive), stay: stops.map((x) => x.leave - x.arrive) }, picks)).toString()}`;
    shareContent({ title: spec.title, text: `${t('arch.plannedOn', { t: spec.title })}\n${dayText}\n${lines}\n${money}`, url });
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('arch.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading" numberOfLines={1} style={styles.topTitle}>{spec?.title ?? t('arch.yourOuting')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator accessibilityLabel={t('arch.loading')} size="large" color={colors.accent} />
          <AppText variant="body" color={colors.textLo}>{t('arch.designing')}</AppText>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{error}</AppText>
          <Button label={t('arch.tryAgain')} variant="secondary" full={false} onPress={compose} />
        </View>
      ) : picks.length === 0 ? (
        <View style={styles.center}>
          <AppText variant="title" style={styles.centerText}>{t('pl.nothing')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>
            {result?.limits?.find((l) => /None$/.test(l.k)) ? limitText(result.limits.find((l) => /None$/.test(l.k))) : t('pl.nothingB')}
          </AppText>
          <Button label={t('arch.adjust')} variant="secondary" full={false} onPress={() => leave(navigation, 'Architect')} />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.summary}>
              <AppText variant="title">{`${dayText}, ${hhmm(stops[0].arrive)}–${hhmm(stops.at(-1).leave)}`}</AppText>
              {result.occasion ? <AppText variant="body">{t(`oc.l_${result.occasion}`)}{stops.some((s) => s.role === 'golden') ? ` ${t('oc.sun', { t: result.sunset })}` : ''}</AppText> : null}
              {req.past ? <AppText variant="bodySemi">{t('pl.past')}</AppText> : null}
              <AppText variant="bodySemi">{cost.perPerson || cost.free ? t('pl.total', { p: formatMoney(cost.perPerson, cur) }) : t('pl.none')}</AppText>
              {cost.people > 1 && cost.perPerson ? <AppText variant="body">{t('pl.group', { p: formatMoney(cost.group, cur), n: cost.people })}</AppText> : null}
              <AppText variant="meta" color={colors.textLo}>{t('pl.left', { b: formatMoney(spec.budget, cur) })}</AppText>
              {cost.guide ? <AppText variant="meta" color={colors.textLo}>{t('pl.guide', { n: cost.guide.n, a: formatMoney(cost.guide.low, cur), b: formatMoney(cost.guide.high, cur) })}</AppText> : null}
              {result.missing > 0 ? <AppText variant="meta" color={colors.textLo}>{t('arch.linkMissing', { n: result.missing })}</AppText> : null}
              {spec.nearAsked && !spec.near ? <AppText variant="meta" color={colors.textLo}>{t('arch.nearLost')}</AppText> : null}
            </View>

            {stops.map((s) => (
              <StopRow key={`${s.item.kind}-${s.item.id}`} s={s} date={req.date} currency={cur} onPress={() => navigation.navigate('ListingDetail', { kind: s.item.kind === 'event' ? 'event' : 'venue', id: s.item.id })} />
            ))}

            {result.limits.length ? <View style={styles.limits}><AppText variant="heading" accessibilityRole="header">{t('pl.limits')}</AppText>{result.limits.map((l) => <AppText key={l.k} variant="body" color={colors.textLo}>{limitText(l)}</AppText>)}</View> : null}
            <AppText variant="caption" color={colors.textMute} style={styles.foot}>{t('pl.foot')}</AppText>
          </ScrollView>

          <View style={styles.actions}>
            <Button label={t('arch.reshuffle')} variant="secondary" onPress={compose} style={styles.actionBtn} />
            <Button label={saving ? t('arch.saving') : t('arch.save')} onPress={onSave} loading={saving} style={styles.actionBtn} />
          </View>
          <TouchableOpacity style={styles.shareRow} onPress={onShare} hitSlop={8} accessibilityRole="button">
            <Icon name="share" size={16} color={colors.textLo} />
            <AppText variant="meta" color={colors.textLo}>{t('arch.share')}</AppText>
          </TouchableOpacity>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs, gap: space.sm },
  topTitle: { flex: 1, textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.base },
  centerText: { textAlign: 'center' },
  body: { padding: space.base, paddingBottom: space.lg, width: '100%', maxWidth: 760, alignSelf: 'center' },
  summary: { marginBottom: space.lg, gap: 4 },
  trip: { paddingVertical: space.sm, paddingStart: 76 },
  stop: { flexDirection: 'row', gap: space.md, paddingVertical: space.base, borderTopWidth: 1, borderTopColor: colors.line }, stopNight: { backgroundColor: colors.shade, borderTopColor: colors.shade, borderRadius: radius.sm, paddingHorizontal: space.md, marginHorizontal: -space.md },
  time: { width: 64 }, stopImg: { width: 76, height: 76, borderRadius: radius.sm, backgroundColor: colors.bgElevated }, stopBody: { flex: 1, minWidth: 0, gap: 3 },
  limits: { gap: space.sm, marginTop: space.lg, paddingTop: space.base, borderTopWidth: 2, borderTopColor: colors.textHi },
  foot: { marginTop: space.md, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.base, paddingTop: space.sm },
  actionBtn: { flex: 1 },
  shareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.md },
});
