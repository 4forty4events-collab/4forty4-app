import React, { useCallback, useMemo, useState } from 'react';
import { intlLocale } from '../lib/i18n/intl';
import { View, ScrollView, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useMyTrips, useOutingEnrichment } from '../lib/coordination/hooks';
import { fetchPlans } from '../lib/plans';
import { CreateTripModal } from '../components/coordination/CreateTripModal';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, radius, useLayout, columnsFor, CONTENT_MAX } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { imageVariant } from '../lib/images/variants';
import { OfflineBanner } from '../components/offline/OfflineBanner';

// Cover fallback (no stop photo yet) + the AI planner card use the brand gradient.
const COVER_FALLBACK = ['#3A2350', '#7A2A57', '#B8532E'];
const AI_GRADIENT = ['#3B1E63', '#5A1E5E', '#241238'];
const SCRIM = ['rgba(8,12,20,0)', 'rgba(8,12,20,0.35)', 'rgba(8,12,20,0.92)'];

const BADGE_TONE = {
  today: { backgroundColor: colors.accent, color: colors.onAccent },
  tonight: { backgroundColor: 'rgba(124,77,215,0.92)', color: '#fff' },
  soon: { backgroundColor: 'rgba(79,163,199,0.9)', color: '#fff' },
  upcoming: { backgroundColor: 'rgba(255,255,255,0.16)', color: '#fff' },
  muted: { backgroundColor: 'rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.85)' },
  cancelled: { backgroundColor: colors.danger, color: '#fff' },
  live: { backgroundColor: colors.success, color: '#fff' },
  done: { backgroundColor: 'rgba(255,255,255,0.14)', color: 'rgba(255,255,255,0.85)' },
};

const EMOJI_RULES = [
  [/birthday|cake/i, '🎂'], [/beach|ocean|sea|coast/i, '🏖️'], [/girls?|ladies|brunch/i, '✨'],
  [/dinner|lunch|food|eat|feast/i, '🍽️'], [/trip|mountain|hike|nature|adventure/i, '⛰️'],
  [/party|club|night/i, '🎉'], [/coffee|cafe|café/i, '☕'], [/date|romantic|anniversary/i, '💕'],
];
function emojiFor(title) {
  for (const [re, e] of EMOJI_RULES) if (re.test(title || '')) return e;
  return '✨';
}

function toYMD(d) { return d.toLocaleDateString('en-CA'); }

// "CANCELLED" always wins; then LIVE NOW for an outing actually under way; then
// "TONIGHT" for an outing happening today whose first stop is timed at/after 17:00,
// "TODAY" otherwise, "TOMORROW", a weekday name within the week, "UPCOMING" beyond
// that, "MEMORIES" once it's past.
//
// LIVE outranks every date-derived label because it is a fact about the present, while
// the others are inferences from a calendar date. It also outranks isPast: an outing
// that runs past midnight is still happening, and reading "MEMORIES" while you are
// standing in the third bar would be the screen contradicting the person holding it.
const TONIGHT_FROM = '17:00';
function outingBadge(startDate, endDate, isPast, { status, earliestTime } = {}) {
  if (status === 'cancelled') return { label: 'CANCELLED', tone: 'cancelled' };
  if (status === 'live') return { label: 'LIVE NOW', tone: 'live' };
  if (status === 'completed') return { label: 'COMPLETED', tone: 'done' };
  if (isPast) return { label: 'MEMORIES', tone: 'muted' };
  if (!startDate) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(`${startDate}T00:00:00`);
  const days = Math.round((start - today) / 86400000);
  const ongoing = days <= 0 && (!endDate || endDate >= toYMD(today));
  if (ongoing) {
    if (earliestTime && earliestTime >= TONIGHT_FROM) return { label: 'TONIGHT', tone: 'tonight' };
    return { label: 'TODAY', tone: 'today' };
  }
  if (days === 1) return { label: 'TOMORROW', tone: 'soon' };
  if (days >= 2 && days <= 6) return { label: start.toLocaleDateString(intlLocale(), { weekday: 'long' }).toUpperCase(), tone: 'soon' };
  return { label: 'UPCOMING', tone: 'upcoming' };
}

const INTL_LOCALE = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };
function fmtDate(ymd, language = 'en') {
  if (!ymd) return null;
  const d = new Date(`${ymd}T00:00:00`);
  return d.toLocaleDateString(INTL_LOCALE[language] ?? undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function AvatarStack({ members, extra }) {
  return (
    <View style={styles.stack}>
      {members.map((m, i) => (
        <View key={m.id ?? i} style={[styles.stackItem, i > 0 && { marginLeft: -10 }]}>
          <Avatar url={m.avatarUrl} name={m.name} size={26} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={[styles.stackItem, styles.stackMore, { marginLeft: -10 }]}>
          <AppText variant="caption" color="#fff">+{extra}</AppText>
        </View>
      ) : null}
    </View>
  );
}

function OutingCard({ card, onPress }) {
  return (
    <TouchableOpacity style={[styles.card, card.cancelled && styles.cardCancelled]} onPress={onPress} activeOpacity={0.92}>
      {card.cover
        ? <ExpoImage source={{ uri: imageVariant(card.cover, 'w800') }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        : <LinearGradient colors={COVER_FALLBACK} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
      <LinearGradient colors={SCRIM} style={StyleSheet.absoluteFill} pointerEvents="none" />

      <View style={styles.badgeRow} pointerEvents="none">
        {card.badge ? (
          <View style={[styles.badge, { backgroundColor: BADGE_TONE[card.badge.tone].backgroundColor }]}>
            <AppText variant="caption" color={BADGE_TONE[card.badge.tone].color}>{card.badge.label}</AppText>
          </View>
        ) : <View />}
        {card.isBlueprint ? (
          <View style={styles.blueprint}><AppText variant="caption" color="#fff">◎ Blueprint</AppText></View>
        ) : null}
      </View>
      {!card.cover ? <AppText style={styles.coverEmoji} pointerEvents="none">{card.emoji}</AppText> : null}

      <View style={styles.cardBody}>
        <AppText variant="heading" color="#fff" numberOfLines={1} style={styles.cardTitle}>{card.title}  {card.emoji}</AppText>
        <AppText variant="label" color="rgba(255,255,255,0.9)" numberOfLines={1} style={styles.meta}>{card.meta}</AppText>

        {card.budget ? (
          <View style={styles.progWrap}>
            <View style={styles.progTrack}>
              <View style={[styles.progFill, { width: `${card.progress}%` }, card.over && styles.progOver]} />
            </View>
            <AppText variant="caption" color="rgba(255,255,255,0.9)">{card.progress}%</AppText>
          </View>
        ) : null}
        {card.members?.length ? (
          <View style={styles.bottomRow}>
            <AvatarStack members={card.members} extra={card.memberCount - card.members.length} />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

// Outings — the single home for everything you've planned: AI/manual budget outings
// AND collaborative trips, redesigned as rich, today-aware experience cards.
export default function TripsScreen({ navigation }) {
  const { session } = useSession();
  const { market } = useMarket();
  const { t, language } = useLocale();
  const insets = useSafeAreaInsets();
  const userId = session?.user?.id ?? null;
  const { data: trips = [], isLoading: tripsLoading, offlineSavedAt: tripsOfflineAt } = useMyTrips(userId);
  const { data: plans = [], isLoading: plansLoading, refetch: refetchPlans } = useQuery({
    queryKey: ['plans', userId ?? null],
    queryFn: () => fetchPlans(userId),
    enabled: !!userId,
  });
  useFocusEffect(useCallback(() => { if (userId) refetchPlans(); }, [userId, refetchPlans]));
  const [createOpen, setCreateOpen] = useState(false);

  const { tripsMap, plansMap } = useOutingEnrichment(trips.map((tr) => tr.id), plans.map((p) => p.id));

  const openTrip = (tr) => navigation.navigate('TripWorkspace', { tripId: tr.id, title: tr.title, myRole: tr.myRole });

  const todayStr = new Date().toLocaleDateString('en-CA');
  // Where an outing files itself. Status leads, date only decides the ordinary case:
  //
  //   live      never past, whatever the calendar says. An outing that runs past
  //             midnight has an end_date of yesterday while people are still out in it,
  //             and a date-only rule would move it to Memories mid-evening.
  //   completed always past the moment it is ended, even on today's date — that is what
  //             "stop it appearing as an active outing" means, and it is why ending one
  //             feels like it did something.
  const isPastTrip = (tr) => {
    if (tr.status === 'live') return false;
    if (tr.status === 'completed') return true;
    const last = tr.endDate || tr.startDate;
    return !!last && last < todayStr;
  };

  // Merge both kinds into one normalized card model. Active first, soonest/newest first.
  const cards = useMemo(() => {
    const tripCards = trips.map((tr) => {
      const e = tripsMap[tr.id] ?? {};
      const past = isPastTrip(tr);
      // A trip's "spent" is the sum of its stops' per-person prices — only meaningful
      // once the owner has set a budget, so the bar stays hidden otherwise.
      const budget = Number(tr.budget) || 0;
      const spent = Number(e.spent) || 0;
      const bits = [
        fmtDate(tr.startDate, language),
        // Friends = everyone on the outing except you; a solo outing shows no count.
        (() => {
          const n = (e.memberIds ?? []).filter((id) => id !== userId).length;
          return n ? (n === 1 ? t('out.friends1') : t('out.friendsN', { n })) : null;
        })(),
        e.placeCount ? (e.placeCount === 1 ? t('out.places1') : t('out.placesN', { n: e.placeCount })) : null,
        budget > 0 ? `${Math.round(spent)} / ${Math.round(budget)} ${tr.currency}` : null,
      ].filter(Boolean);
      return {
        key: `trip-${tr.id}`, kind: 'trip', past, sortKey: tr.startDate || tr.createdAt || '',
        title: tr.title, emoji: emojiFor(tr.title), cover: e.cover ?? null,
        badge: outingBadge(tr.startDate, tr.endDate, past, { status: tr.status, earliestTime: e.earliestTime }),
        isBlueprint: !!tr.isPublic,
        cancelled: tr.status === 'cancelled',
        meta: bits.join('  ·  ') || t('out.tapToOpen'), members: e.members ?? [], memberCount: e.memberCount ?? 0,
        budget, progress: budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0, over: spent > budget,
        onPress: () => openTrip(tr),
      };
    });
    const planCards = plans.map((p) => {
      const e = plansMap[p.id] ?? {};
      const budget = Number(p.total_budget) || 0;
      const progress = budget > 0 ? Math.min(100, Math.round((Number(p.spent) || 0) / budget * 100)) : 0;
      return {
        key: `plan-${p.id}`, kind: 'plan', past: false, sortKey: p.created_at || '',
        title: p.name || t('out.outingPlan'), emoji: emojiFor(p.name), cover: e.cover ?? null,
        badge: null, isBlueprint: false,
        meta: `${p.itemCount} stop${p.itemCount === 1 ? '' : 's'}  ·  ${p.spent} / ${budget} ${p.currency}`,
        budget, progress, over: (Number(p.spent) || 0) > budget,
        onPress: () => navigation.navigate('PlanDetail', { planId: p.id }),
      };
    });
    return [...tripCards, ...planCards].sort((a, b) => {
      if (a.past !== b.past) return a.past ? 1 : -1;
      return String(b.sortKey).localeCompare(String(a.sortKey));
    });
  }, [trips, plans, tripsMap, plansMap, userId]);

  const activeCards = cards.filter((c) => !c.past);
  const pastCards = cards.filter((c) => c.past);
  const isLoading = tripsLoading || plansLoading;
  // Desktop: entry points side by side, outings as a grid inside a centred measure.
  const { isDesktop, contentW, gutter } = useLayout();
  const measure = Math.min(contentW - gutter * 2, CONTENT_MAX);
  const cols = isDesktop ? columnsFor(measure, 340, space.base, 3) : 1;
  const colW = cols > 1 ? Math.floor((measure - space.base * (cols - 1)) / cols) : null;
  const cell = (key, node, dim) => (colW ? <View key={key} style={[{ width: colW }, dim && styles.pastWrap]}>{node}</View> : (dim ? <View key={key} style={styles.pastWrap}>{node}</View> : node));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={[styles.header, isDesktop && { paddingHorizontal: gutter, paddingTop: space.xl, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' }]}>
        <View style={{ flex: 1 }}>
          <AppText variant="display" style={styles.hTitle}>{t('out.title')}</AppText>
          <AppText variant="label" color={colors.textLo}>{t('out.tagline')}</AppText>
        </View>
        {userId ? (
          <TouchableOpacity style={styles.newBtn} onPress={() => setCreateOpen(true)} activeOpacity={0.85}>
            <Icon name="plus" size={16} color={colors.onAccent} />
            <AppText variant="label" color={colors.onAccent}>{t('out.newOuting')}</AppText>
          </TouchableOpacity>
        ) : null}
      </View>

        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }, isDesktop && { paddingHorizontal: gutter, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' }]} showsVerticalScrollIndicator={false}>
          <OfflineBanner savedAt={tripsOfflineAt} style={{ marginHorizontal: 0 }} />
          <View style={isDesktop ? styles.deskPair : null}>
          {/* Outing planner: composes a day from real places (deterministic, no AI). */}
          <TouchableOpacity style={[styles.aiCard, isDesktop && { flex: 1 }]} onPress={() => navigation.navigate('Architect')} activeOpacity={0.9}>
            <LinearGradient colors={AI_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.aiGlow} pointerEvents="none" />
            <View style={styles.aiSpark}><Icon name="spark" size={22} color="#fff" fill /></View>
            <View style={{ flex: 1 }}>
              <AppText variant="heading" color="#fff">{t('out.planOuting')}</AppText>
              <AppText variant="label" color="rgba(255,255,255,0.78)" style={styles.aiSub}>{t('out.planOutingSub')}</AppText>
            </View>
            <Icon name="chevronRight" size={20} color="rgba(255,255,255,0.85)" />
          </TouchableOpacity>

          {/* Blueprints — browse & clone perfect days others have shared. */}
          <TouchableOpacity style={[styles.blueprintRow, isDesktop && { flex: 1, marginTop: 0 }]} onPress={() => navigation.navigate('Blueprints')} activeOpacity={0.85}>
            <AppText style={styles.blueprintIcon}>◎</AppText>
            <View style={{ flex: 1 }}>
              <AppText variant="bodySemi" color={colors.textHi}>{t('out.browseBlueprints')}</AppText>
              <AppText variant="caption" color={colors.textLo}>{t('out.browseBlueprintsSub')}</AppText>
            </View>
            <Icon name="chevronRight" size={18} color={colors.textMute} />
          </TouchableOpacity>
          </View>

          {!userId ? (
            // Guests can plan with the AI and browse Blueprints (both above); saving an
            // outing, inviting people and splitting costs need an account.
            <View style={styles.guestCard}>
              <AppText variant="heading">{t('out.guestTitle')}</AppText>
              <AppText variant="body" color={colors.textLo}>{t('out.guestBody')}</AppText>
              <Button label="Sign in" onPress={() => navigation.navigate('SignIn')} full={false} />
            </View>
          ) : isLoading ? (
            <View style={styles.center}><ActivityIndicator accessibilityLabel={t('out.loading')} size="large" color={colors.accent} /></View>
          ) : cards.length === 0 ? (
            <View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('coordination.noTrips')}</AppText></View>
          ) : (
            <>
              <AppText variant="caption" color={colors.textMute} style={styles.sectionHeader}>YOUR OUTINGS</AppText>
              <View style={colW ? styles.grid : null}>{activeCards.map((c) => cell(c.key, <OutingCard card={c} onPress={c.onPress} />, false))}</View>

              {pastCards.length > 0 ? (
                <>
                  <AppText variant="caption" color={colors.textMute} style={styles.sectionHeader}>MEMORIES</AppText>
                  <View style={colW ? styles.grid : null}>{pastCards.map((c) => cell(c.key, <OutingCard card={c} onPress={c.onPress} />, true))}</View>
                </>
              ) : null}
            </>
          )}
        </ScrollView>

      <CreateTripModal visible={createOpen} onClose={() => setCreateOpen(false)} userId={userId} market={market} onCreated={openTrip} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: 60 },
  emptyText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.base },
  hTitle: { marginBottom: 2 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 9, paddingHorizontal: 14 },
  content: { paddingHorizontal: space.base },
  guestCard: { gap: space.sm, marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'flex-start' },
  deskPair: { flexDirection: 'row', gap: space.base, alignItems: 'stretch' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.base },

  aiCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.xl, overflow: 'hidden', padding: space.base, minHeight: 96, borderWidth: 1, borderColor: 'rgba(180,120,255,0.35)' },
  aiGlow: { position: 'absolute', right: -40, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(180,80,220,0.35)' },
  aiSpark: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  aiSub: { marginTop: 3, lineHeight: 18 },

  blueprintRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md, padding: space.base, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  blueprintIcon: { fontSize: 22, color: colors.accent2, width: 26, textAlign: 'center' },

  sectionHeader: { marginTop: space.xl, marginBottom: space.sm },
  pastWrap: { opacity: 0.7 },

  card: { height: 168, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated2, marginBottom: space.md, justifyContent: 'flex-end' },
  cardCancelled: { opacity: 0.62 },
  badgeRow: { position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 9 },
  blueprint: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(11,18,32,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 9 },
  coverEmoji: { position: 'absolute', top: space.lg, right: space.base, fontSize: 40, opacity: 0.9 },
  cardBody: { padding: space.base, gap: 5 },
  cardTitle: { fontSize: 20 },
  meta: {},
  progWrap: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 2 },
  progTrack: { flex: 1, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  progFill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  progOver: { backgroundColor: colors.danger },
  bottomRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: 'rgba(11,18,32,0.9)', borderRadius: 15 },
  stackMore: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.bgElevated2, alignItems: 'center', justifyContent: 'center' },
});
