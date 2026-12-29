import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { MessagesButton } from '../components/social/MessagesButton';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useMyTrips, useOutingEnrichment } from '../lib/coordination/hooks';
import { useOpenOutings } from '../lib/coordination/joining';
import { useUpcomingBirthdays } from '../lib/birthdays';
import { CreateTripModal } from '../components/coordination/CreateTripModal';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, radius, useLayout, CONTENT_MAX } from '../lib/theme';
import { CoverImage } from '../components/ui/CoverImage';
import { RouteMark } from '../components/ui/RouteMark';
import { DateSlab } from '../components/events/EventRow';
import { Appear } from '../components/motion';
import { BirthdaysAhead } from '../components/birthdays/BirthdaysAhead';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { ExcursionsAhead, useProgramme } from '../components/feed/Happening';
import { OpenOutings } from '../components/coordination/OpenOutings';
import { OfflineBanner } from '../components/offline/OfflineBanner';

function toYMD(d) { return d.toLocaleDateString('en-CA'); }

// What an outing's date means today. A live outing outranks its calendar date: one that runs
// past midnight is still happening. "Tonight" needs a first stop timed at or after 17:00.
const TONIGHT_FROM = '17:00';
function outingBadge(startDate, endDate, isPast, { status, earliestTime } = {}, t) {
  if (status === 'cancelled') return { label: t('out.bCancelled'), tone: 'cancelled' };
  if (status === 'live') return { label: t('out.bLive'), tone: 'live' };
  if (status === 'completed') return { label: t('out.bDone'), tone: 'quiet' };
  if (isPast || !startDate) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(`${startDate}T00:00:00`) - today) / 86400000);
  if (days <= 0 && (!endDate || endDate >= toYMD(today))) return { label: t(earliestTime >= TONIGHT_FROM ? 'out.bTonight' : 'out.bToday'), tone: 'hot' };
  if (days === 1) return { label: t('out.bTomorrow'), tone: 'hot' };
  return { label: t('ev.inDays', { n: days }), tone: 'quiet' };
}
const TONE = {
  cancelled: { bg: colors.danger, fg: colors.bgBase },
  live: { bg: colors.live, fg: colors.onLive },
  hot: { bg: colors.mark, fg: colors.onMark },
  quiet: { bg: 'transparent', fg: colors.textLo, line: colors.lineStrong },
};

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
        <View key={m.id ?? i} style={[styles.stackItem, i > 0 && { marginStart: -10 }]}>
          <Avatar url={m.avatarUrl} name={m.name} size={26} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={[styles.stackItem, styles.stackMore, { marginStart: -10 }]}>
          <AppText variant="caption">+{extra}</AppText>
        </View>
      ) : null}
    </View>
  );
}

function Badge({ badge }) {
  if (!badge) return null;
  const tone = TONE[badge.tone];
  return <View style={[styles.badge, { backgroundColor: tone.bg, borderColor: tone.line ?? tone.bg }]}><AppText variant="caption" color={tone.fg}>{badge.label}</AppText></View>;
}

// The leaf that dates an outing, the same one events wear. No date, no leaf.
function Leaf({ card, size }) {
  if (!card.date) return <View style={[styles.noLeaf, size === 'lg' && styles.noLeafLg]}><Icon name="calendar" size={22} color={colors.textLo} /></View>;
  return <DateSlab iso={`${card.date}T12:00:00Z`} hot={card.badge?.tone === 'hot'} size={size} />;
}

// One outing as a diary entry: its day, its name, its route, who is coming.
function OutingRow({ card, onPress }) {
  const photo = !!card.cover && !card.past; // still ahead: its picture leads; a past one is a line in the diary
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, photo && styles.rowPhoto, (pressed || hovered) && styles.rowOn]}>
      {photo ? <View><CoverImage uri={card.cover} style={styles.photo} fallbackColor={colors.forest} />{card.date ? <View style={styles.photoLeaf}><Leaf card={card} /></View> : null}</View> : <Leaf card={card} />}
      <View style={styles.rowWords}>
        <Badge badge={card.badge} />
        <AppText variant="heading" numberOfLines={2}>{card.title}</AppText>
        {card.meta ? <AppText variant="meta" color={colors.textLo}>{card.meta}</AppText> : null}
        <RouteMark stops={card.places} style={styles.route} />
      </View>
      {card.cover && !photo ? <CoverImage uri={card.cover} style={styles.thumb} fallbackColor={colors.forest} /> : null}
    </Pressable>
  );
}

// The next outing gets the room: it is what you came here for.
function OutingLead({ card, onPress, wide }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.lead, wide && styles.leadWide, pressed && { opacity: 0.9 }]}>
      {card.cover ? <CoverImage uri={card.cover} variant="hero" style={[styles.leadImg, wide && styles.leadImgWide]} fallbackColor={colors.forest} /> : null}
      <View style={[styles.leadWords, wide && { flex: 1 }]}>
        <View style={styles.leadTop}>
          <Leaf card={card} size="lg" />
          <View style={{ flex: 1, gap: 6 }}>
            <Badge badge={card.badge} />
            <AppText variant="display" numberOfLines={3}>{card.title}</AppText>
          </View>
        </View>
        {card.meta ? <AppText variant="body" color={colors.textLo}>{card.meta}</AppText> : null}
        <RouteMark stops={card.places} />
        {card.members.length ? <AvatarStack members={card.members} extra={card.memberCount - card.members.length} /> : null}
      </View>
    </Pressable>
  );
}

const WAIT_MS = 4000;
const NO_DETAILS = {};

// Outings — the single home for everything you've planned, as rich, today-aware
// experience cards. (Legacy budget plans are retired from the UI; see below.)
export default function TripsScreen({ navigation }) {
  const { session } = useSession();
  const { market } = useMarket();
  const { t, language } = useLocale();
  const insets = useSafeAreaInsets();
  const userId = session?.user?.id ?? null;
  const { data: trips = [], isLoading: tripsLoading, offlineSavedAt: tripsOfflineAt } = useMyTrips(userId);
  // Legacy budget plans (budget_plans/budget_items) are retired from the UI: Outings is
  // the one planning journey. Their rows are untouched in the database; nothing here
  // reads or writes them any more.
  const [createOpen, setCreateOpen] = useState(false);

  const { tripsMap: details, isLoading: detailsLoading } = useOutingEnrichment(trips.map((tr) => tr.id), []);
  // The page fills in from the top down and nothing already shown moves: pictures, routes and people
  // are part of an outing's row from its first frame, and a section waits for the ones above it. All
  // of them load at the same time. A slow connection gets the plain rows after WAIT_MS, and they stay
  // plain until the next visit: a picture that arrives late would push the row somebody is reaching for.
  const programme = useProgramme(market); const openOnes = useOpenOutings({ market, hostId: null, userId, limit: 12 }); const birthdaysQ = useUpcomingBirthdays(userId);
  const [late, setLate] = useState(false); useEffect(() => { const id = setTimeout(() => setLate(true), WAIT_MS); return () => clearTimeout(id); }, []);
  const listReady = !userId || (!tripsLoading && (!detailsLoading || late));
  const [plain, setPlain] = useState(false); const shownPlain = !!userId && late && !tripsLoading && trips.length > 0 && detailsLoading;
  useEffect(() => { if (shownPlain) setPlain(true); }, [shownPlain]); useFocusEffect(useCallback(() => () => setPlain(false), []));
  const tripsMap = plain ? NO_DETAILS : details;
  // Below the outings each section waits for the one above it, however long: nothing is put in between.
  const showTrips = listReady && !programme.isLoading; const showOpen = showTrips && !openOnes.isLoading; const showRest = showOpen && !birthdaysQ.isLoading;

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
      const past = isPastTrip(tr) || tr.status === 'cancelled';
      // A trip's "spent" is the sum of its stops' per-person prices — only meaningful
      // once the owner has set a budget, so the bar stays hidden otherwise.
      const budget = Number(tr.budget) || 0;
      const spent = Number(e.spent) || 0;
      const bits = [
        fmtDate(tr.startDate, language),
        // A solo outing shows no count.
        (() => {
          const n = (e.memberIds ?? []).filter((id) => id !== userId).length;
          return n ? t('join.goingN', { n: n + 1 }) : null;
        })(),
        e.placeCount ? (e.placeCount === 1 ? t('out.places1') : t('out.placesN', { n: e.placeCount })) : null,
        budget > 0 ? t('out.spentOf', { a: Math.round(spent), b: Math.round(budget), c: tr.currency }) : null,
        tr.isPublic ? t('out.shared') : null,
      ].filter(Boolean);
      return {
        key: `trip-${tr.id}`, past, live: tr.status === 'live', date: tr.startDate || null, sortKey: tr.startDate || tr.createdAt || '',
        title: tr.title, cover: e.cover ?? null, places: e.placeCount ?? 0,
        badge: outingBadge(tr.startDate, tr.endDate, past, { status: tr.status, earliestTime: e.earliestTime }, t),
        meta: bits.join(' · '), members: e.members ?? [], memberCount: e.memberCount ?? 0,
        onPress: () => openTrip(tr),
      };
    });
    // Soonest first while it's ahead of you, most recent first once it's behind.
    return tripCards.sort((a, b) => (a.past && b.past ? String(b.sortKey).localeCompare(String(a.sortKey)) : String(a.sortKey).localeCompare(String(b.sortKey))));
  }, [trips, tripsMap, userId, t, language]);

  const dated = cards.filter((c) => !c.past && c.date);
  const lead = dated.find((c) => c.live) ?? dated[0] ?? null;
  const groups = [
    { key: 'later', items: dated.filter((c) => c !== lead) },
    { key: 'noDate', items: cards.filter((c) => !c.past && !c.date) },
    { key: 'past', items: cards.filter((c) => c.past) },
  ].filter((g) => g.items.length);
  const { isDesktop, gutter } = useLayout();
  const frame = isDesktop ? { paddingHorizontal: gutter, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' } : null;

  // Three other ways to start: from something with a date, let Purday compose a day, or copy someone's.
  const starts = (
    <View style={isDesktop ? styles.startsDesk : styles.starts}>
      {[
        { key: 'event', icon: 'ticket', title: t('out.findEvent'), body: t('out.findEventSub'), go: () => navigation.navigate('DailyPulse') },
        { key: 'plan', icon: 'directions', title: t('out.planOuting'), body: t('out.planOutingSub'), go: () => navigation.navigate('Architect') },
        { key: 'blue', icon: 'compass', title: t('out.browseBlueprints'), body: t('out.browseBlueprintsSub'), go: () => navigation.navigate('Blueprints') },
      ].map((a) => (
        <Pressable key={a.key} onPress={a.go} accessibilityRole="button" style={({ pressed, hovered }) => [styles.start, (pressed || hovered) && styles.startOn]}>
          <Icon name={a.icon} size={22} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{a.title}</AppText>
            <AppText variant="meta" color={colors.textLo}>{a.body}</AppText>
          </View>
        </Pressable>
      ))}
    </View>
  );

  const list = !userId ? (
    // Guests can compose a day and browse Blueprints; saving an outing, inviting people
    // and splitting costs need an account.
    <View style={styles.note}>
      <AppText variant="title">{t('out.guestTitle')}</AppText>
      <AppText variant="body" color={colors.textLo}>{t('out.guestBody')}</AppText>
      <Button label={t('pp.signIn')} onPress={() => navigation.navigate('SignIn')} full={false} style={styles.noteBtn} />
    </View>
  ) : !listReady ? (
    <View style={styles.center}><ActivityIndicator accessibilityLabel={t('out.loading')} size="large" color={colors.accent} /></View>
  ) : cards.length === 0 ? (
    <View style={styles.note}>
      <AppText variant="title">{t('out.emptyT')}</AppText>
      <AppText variant="body" color={colors.textLo}>{t('out.emptyB')}</AppText>
      <Button label={t('out.newOuting')} icon="plus" onPress={() => setCreateOpen(true)} full={false} style={styles.noteBtn} />
    </View>
  ) : (
    <>
      {lead ? (
        <>
          <AppText variant="title" accessibilityRole="header" style={styles.groupTitle}>{t(lead.live ? 'out.bLive' : 'out.next')}</AppText>
          <Appear><OutingLead card={lead} onPress={lead.onPress} wide={isDesktop} /></Appear>
        </>
      ) : null}
      {groups.map((g) => (
        <View key={g.key} style={styles.group}>
          <AppText variant="title" accessibilityRole="header" style={styles.groupTitle}>{t(`out.${g.key}`)}</AppText>
          <View style={isDesktop ? styles.grid : null}>
            {g.items.map((c, i) => <Appear key={c.key} index={i} style={isDesktop ? styles.gridCell : null}><OutingRow card={c} onPress={c.onPress} /></Appear>)}
          </View>
        </View>
      ))}
    </>
  );

  const open = <>{showTrips ? <ExcursionsAhead market={market} navigation={navigation} /> : null}{showOpen ? <OpenOutings navigation={navigation} market={market} userId={userId} showEmpty hideJoined /> : null}</>;
  const birthdays = userId ? <BirthdaysAhead userId={userId} market={market} navigation={navigation} /> : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xxl }, frame]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <AppText variant="display" accessibilityRole="header">{t('out.title')}</AppText>
          </View>
          <MessagesButton userId={userId} />
          {userId ? <Button full={false} icon="plus" label={t('out.newOuting')} onPress={() => setCreateOpen(true)} /> : null}
        </View>
        <OfflineBanner savedAt={tripsOfflineAt} style={{ marginHorizontal: 0 }} />
        {list}{open}{showRest ? <>{birthdays}{starts}</> : null}
      </ScrollView>

      <CreateTripModal visible={createOpen} onClose={() => setCreateOpen(false)} userId={userId} market={market} onCreated={(tr) => navigation.navigate('TripWorkspace', { tripId: tr.id, title: tr.title, myRole: 'owner', justCreated: true })} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  content: { paddingHorizontal: space.base },
  center: { alignItems: 'center', paddingVertical: 60 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.lg, paddingBottom: space.lg },

  starts: { marginBottom: space.xl },
  startsDesk: { flexDirection: 'row', gap: space.xl, marginBottom: space.xxl },
  start: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', flexDirection: 'row', gap: space.md, paddingVertical: space.base, borderTopWidth: 1, borderTopColor: colors.line },
  startOn: { borderTopColor: colors.accent },

  note: { gap: space.sm, maxWidth: 520, paddingVertical: space.lg },
  noteBtn: { alignSelf: 'flex-start', marginTop: space.sm },

  group: { marginBottom: space.xxl },
  groupTitle: { marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl },
  gridCell: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%' },

  row: { flexDirection: 'row', gap: space.base, paddingVertical: space.base, borderTopWidth: 1, borderTopColor: colors.line },
  rowOn: { borderTopColor: colors.textHi },
  rowPhoto: { flexDirection: 'column', gap: space.md, borderTopWidth: 0 }, photo: { width: '100%', height: 200, borderRadius: radius.sm }, photoLeaf: { position: 'absolute', top: space.md, start: space.md },
  rowWords: { flex: 1, minWidth: 0, gap: 3 },
  route: { marginTop: 6 },
  thumb: { width: 84, height: 84, borderRadius: radius.sm },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.sm, minHeight: 24, justifyContent: 'center', paddingHorizontal: space.sm },
  noLeaf: { width: 58, height: 76, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  noLeafLg: { width: 82, height: 104 },

  lead: { marginBottom: space.xxl, gap: space.base },
  leadWide: { flexDirection: 'row', alignItems: 'center', gap: space.xxl },
  leadImg: { width: '100%', height: 200, borderRadius: radius.sm },
  leadImgWide: { width: '52%', height: 320 },
  leadWords: { gap: space.md },
  leadTop: { flexDirection: 'row', gap: space.base },

  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 2, borderColor: colors.bgBase, borderRadius: 15 },
  stackMore: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.bgElevated2, alignItems: 'center', justifyContent: 'center' },
});
