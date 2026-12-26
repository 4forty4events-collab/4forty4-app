import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { leave } from '../lib/leave';
import { View, Image, ScrollView, TouchableOpacity, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText } from '../lib/i18n/errors';
import { useSession } from '../providers/SessionProvider';
import { normalizeVenue, normalizeEvent } from '../lib/feed';
import { composeOuting, restoreOuting } from '../lib/plans';
import { specFromParams, decodeStops, encodeStops, outingParams } from '../lib/architect/outingLink';
import { getOutingNear } from '../lib/architect/outingNear';
import { outingTitle } from '../lib/architect/intents';
import { createGroupTrip, addTripItems, setTripBudget } from '../lib/coordination/coordinationRepository';
import { slotFor } from '../lib/architect/intents';
import { CATEGORY_COLORS, categoryLabel } from '../lib/categories';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { imageVariant } from '../lib/images/variants';
import { shareContent } from '../lib/share';
import { useLocale } from '../providers/LocaleProvider';
import { catText } from '../components/moment/RouteTimeline';
import { formatDistance } from '../lib/geo';

function StopRow({ index, item, currency, onPress }) {
  const { t, isRTL } = useLocale();
  const slot = slotFor(item.category);
  const catColor = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  const km = item.distanceM != null ? formatDistance(item.distanceM) : null;
  return (
    <Pressable style={styles.stop} onPress={onPress} accessibilityRole="button">
      <View style={styles.stopIndexCol}>
        <View style={styles.stopDot}><AppText variant="caption" color={colors.onAccent}>{index + 1}</AppText></View>
        <View style={styles.stopLine} />
      </View>
      {item.imageUrl
        ? <Image source={{ uri: imageVariant(item.imageUrl, 'card') }} style={styles.stopImg} />
        : <View style={[styles.stopImg, { backgroundColor: catColor }]} />}
      <View style={styles.stopBody}>
        <AppText variant="caption" color={colors.accent2}>{slot.emoji} {t(`arch.s_${slot.key}`)}</AppText>
        <AppText variant="bodySemi" numberOfLines={1}>{item.title}</AppText>
        <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
          {catText(item.category, t)}{km ? ` · ${km}` : ''} · {item.priceKnown === false ? t('arch.priceNotListed') : item.plannerCost === 0 ? t('arch.free') : `~${item.plannerCost} ${currency}`}
        </AppText>
      </View>
      <Icon name="forward" size={18} color={colors.textMute} />
    </Pressable>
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
  const spec = useMemo(() => {
    const sp = specFromParams(p, { near: getOutingNear() });
    const title = language === 'en' ? outingTitle(sp.who, sp.vibe) : t('arch.titleTpl', { vibe: t(`arch.tv_${sp.vibe}`), who: t(`arch.tw_${sp.who ?? 'none'}`) }).trim();
    return { ...sp, title };
  }, [p.vibe, p.budget, p.when, p.who, p.cur, p.m, p.near, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const initialStops = useRef(decodeStops(p.stops));
  const userId = session?.user?.id ?? null;

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const seen = useRef(new Set());
  const compose = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let r;
      if (initialStops.current.length) {
        // Opened from a link or refreshed: show exactly those stops.
        r = await restoreOuting({ stops: initialStops.current, budget: spec.budget, near: spec.near }, normalizeVenue, normalizeEvent);
        initialStops.current = [];
        if (!r.picked.length) { setError(t('arch.linkGone')); setResult(null); return; }
      } else {
        r = await composeOuting({ ...spec, exclude: seen.current }, normalizeVenue, normalizeEvent);
        if (r.picked.length) navigation.setParams({ stops: encodeStops(r.picked) });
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

  const picks = result?.picked ?? [];
  const overBudget = spec ? spec.budget : 0;

  const onSave = async () => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (!picks.length) return;
    setSaving(true);
    try {
      // Saved as a real outing (not a legacy budget plan): the same workspace where friends
      // can join, vote, chat and split costs. Stops keep the composed order; per-stop costs
      // come from each listing's own price in the workspace, and the chosen budget is set.
      const trip = await createGroupTrip({ title: spec.title || t('arch.myOuting'), market: spec.market, startDate: null, endDate: null });
      await addTripItems(trip.id, picks.map((p, i) => ({ target: { type: p.kind === 'event' ? 'event' : 'venue', id: p.id }, sortOrder: i })), userId);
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
    const lines = picks.map((p, i) => `${i + 1}. ${p.title}`).join('\n');
    const unpriced = picks.filter((p) => p.priceKnown === false).length;
    const cost = `~${result.spent} ${spec.currency}${unpriced ? t('arch.shareUnpriced', { n: unpriced }) : ''}`;
    // The link reopens these stops; it never includes a position.
    const url = `https://purday.app/outing?${new URLSearchParams(outingParams({ ...spec, near: null }, picks)).toString()}`;
    shareContent({ title: spec.title, text: `${t('arch.plannedOn', { t: spec.title })}\n${lines}\n${cost}`, url });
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
          <AppText variant="title" style={styles.centerText}>{t('arch.nothingFits')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>
            {result?.listedCount > 0 && result?.candidateCount === 0 ? t('arch.nothingOpenBody') : t('arch.nothingFitsBody')}
          </AppText>
          <Button label={t('arch.adjust')} variant="secondary" full={false} onPress={() => leave(navigation, 'Architect')} />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.summary}>
              <AppText variant="bodySemi" color={colors.textHi}>
                {picks.length === 1 ? t('arch.summary1', { s: result.spent, b: overBudget, c: spec.currency }) : t('arch.summaryN', { n: picks.length, s: result.spent, b: overBudget, c: spec.currency })}
              </AppText>
              {picks.some((p) => p.priceKnown === false) ? (
                <AppText variant="meta" color={colors.textLo}>
                  {t('arch.pricedOnly', { n: picks.filter((p) => p.priceKnown === false).length })}
                </AppText>
              ) : null}
              <AppText variant="meta" color={colors.textLo}>
                {result.typeCount >= 2 ? t('arch.varied') : t('arch.focused')}
              </AppText>
              {result.missing > 0 ? (
                <AppText variant="meta" color={colors.textLo}>{t('arch.linkMissing', { n: result.missing })}</AppText>
              ) : null}
              {spec.nearAsked && !spec.near ? (
                <AppText variant="meta" color={colors.textLo}>{t('arch.nearLost')}</AppText>
              ) : null}
              {result.recycled > 0 ? (
                <AppText variant="meta" color={colors.textLo}>{t('arch.recycled', { n: result.recycled })}</AppText>
              ) : null}
            </View>

            {picks.map((item, i) => (
              <StopRow key={`${item.kind}-${item.id}`} index={i} item={item} currency={spec.currency} onPress={() => navigation.navigate('ListingDetail', { kind: item.kind === 'event' ? 'event' : 'venue', id: item.id })} />
            ))}

            <AppText variant="caption" color={colors.textMute} style={styles.foot}>{t('arch.foot')}</AppText>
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
  body: { padding: space.base, paddingBottom: space.lg },
  summary: { marginBottom: space.md, gap: 2 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  stopIndexCol: { alignItems: 'center', width: 22 },
  stopDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  stopLine: { flex: 1, width: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginTop: 2, minHeight: 12 },
  stopImg: { width: 60, height: 60, borderRadius: radius.md, backgroundColor: colors.bgElevated },
  stopBody: { flex: 1, gap: 2 },
  foot: { marginTop: space.md, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.base, paddingTop: space.sm },
  actionBtn: { flex: 1 },
  shareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.md },
});
