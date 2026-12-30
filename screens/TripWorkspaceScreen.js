import React, { useState, useMemo, useEffect, useRef } from 'react';
import { leave } from '../lib/leave';
import {
  View, Image, TextInput, ScrollView, FlatList, TouchableOpacity, Pressable, KeyboardAvoidingView, Platform, Switch, ActivityIndicator, Modal, Alert, StyleSheet,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
// Stop rows swipe to delete on native (components/planit/SwipeRow); web uses the sheet action.
import { SwipeRow } from '../components/planit/SwipeRow';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtime/topic';
import { addSave, removeSave } from '../lib/saves';
import { useSession } from '../providers/SessionProvider';
import { errorText } from '../lib/i18n/errors';
import { useLocale } from '../providers/LocaleProvider';
import {
  useTripItinerary, useAddTripItem, useAddTripItems, useRemoveTripItem,
  useUpdateTripItem, useReorderTripItems, useAdminDeleteTrip,
  useTripMessages, useSendTripMessage, useSetTripPublic,
  useSetTripBudget, useSetTripStatus,
  useToggleReaction, usePinMessage, useTripChatReads, useMarkChatRead,
} from '../lib/coordination/hooks';
import { CHAT_REACTIONS, deleteTripMessage, normalizeTripMessage } from '../lib/coordination/coordinationRepository';
import {
  useStartOuting, useCheckInStop, useCompleteStop, useSkipStop, useEndOuting,
  useTripPresence, useSetPresence,
} from '../lib/live/hooks';
import { useLiveLocation } from '../lib/live/useLiveLocation';
import { navigateToStop } from '../lib/live/navigate';
import { LiveOutingPanel } from '../components/live/LiveOutingPanel';
import { OutingSummarySheet } from '../components/live/OutingSummarySheet';
import { LiveDot } from '../components/live/LiveDot';
import { AiSuggestionCard } from '../components/coordination/AiSuggestionCard';
import { VenuePickerModal } from '../components/coordination/VenuePickerModal';
import { TripMoneyPanel } from '../components/coordination/TripMoneyPanel';
import { appendSortOrder } from '../components/coordination/AddToTripSheet';
import { AppText, colors, space, radius, fonts, useLayout, tint } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { intlLocale } from '../lib/i18n/intl';
import { SurpriseBanner } from '../components/birthdays/SurpriseBanner';
import { OutingWelcome } from '../components/coordination/OutingWelcome';
import { InviteSheet } from '../components/coordination/InviteSheet';
import { CreateTripModal } from '../components/coordination/CreateTripModal';
import { PersonLink } from '../components/common/PersonLink';
import { OfflineBanner } from '../components/offline/OfflineBanner';
import { PeopleSheet } from '../components/coordination/PeopleSheet';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { CallButtons } from '../components/calls/CallButtons';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';
import { KeyboardAwareView, fitSheet } from '../components/ui/KeyboardAwareView';
import { useComposer } from '../lib/chat/useComposer';
import { useTyping } from '../lib/chat/live';
import { purgePhotos } from '../lib/chat/photos';
import { canEditNow } from '../lib/chat/extras';
import { ComposerNote, Edited, PhotoBubble, PlusButton, Presence } from '../components/chat/Extras';
import { VoiceBubble } from '../components/voice/VoiceBubble';
import { VoiceComposer } from '../components/voice/VoiceComposer';
import { useVoiceAvailable, useVoiceMeta } from '../lib/voice/hooks';
import { purgeVoice } from '../lib/voice/voiceRepository';
import { stop as stopVoice } from '../lib/voice/player';
import { ComposerInput, useChatScroll, NewBelow, useOutbox, Outbox, composerData } from '../components/chat/Composer';
import { keepFocus } from '../lib/web/keyboard';
import { StopSheet } from '../components/planit/StopSheet';
import { StopBadges } from '../components/planit/StopBadges';
import { WhatIfSheet } from '../components/planit/WhatIfSheet';
import { AddPlaceSheet } from '../components/planit/AddPlaceSheet';
import { useAlternativesByItem, usePlanVersion, useApplyPlanChanges, useAddAlternative } from '../lib/planit/hooks';
import { planTotals, scheduleConflicts, stopBadges, stopCost, placementOps, applyOps, conflictText } from '../lib/planit/scenario';
import { sanitizeCustomPlace } from '../lib/planit/planitRepository';
import { formatMoney } from '../lib/money';
import { imageVariant } from '../lib/images/variants';
import { CoverImage } from '../components/ui/CoverImage';
import { CATEGORY_COLORS } from '../lib/categories';
import { TripShortlistPanel } from '../components/coordination/TripShortlistPanel';
import { AroundPlanPanel } from '../components/coordination/AroundPlanPanel';

// A stop's place in the run of the day, in words. Returns null on an outing that hasn't
// started, so a plan's timeline stays clean.
function stopStateLabel(it, t) {
  switch (it?.state) {
    case 'current':   return t(it.arrivedAt ? (it.checkinVerified ? 'out.stHereC' : 'out.stHere') : 'out.stNext');
    case 'completed': return t(it.checkinVerified ? 'out.stDoneC' : 'out.stDone');
    case 'skipped':   return t('out.stSkipped');
    case 'cancelled': return t('out.stCancelled');
    default:          return null;
  }
}

function stopStateColor(it) {
  if (it?.state === 'current') return colors.accent;
  if (it?.state === 'completed') return it.checkinVerified ? colors.success : colors.textLo;
  return colors.textMute;
}

function groupByDay(items) {
  const map = new Map();
  items.forEach((it) => {
    const k = it.dayDate ?? '—';
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  });
  return Array.from(map.entries());
}

// Stop times are stored free-form ("HH:MM"). Accept 9, 9:5, 0930, 19h30 and normalize;
// return null for anything that isn't a real time so we never persist junk.
function normalizeTime(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})\s*[:hH.]?\s*(\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export default function TripWorkspaceScreen({ route, navigation }) {
  // title/myRole are a head start from the list; opened from a link or a reload only
  // tripId is present, and the loaded trip supplies the title.
  const { tripId, title: titleParam, myRole, justCreated, tab: tabParam } = route.params ?? {};
  const { session, profile } = useSession();
  const { t, language, isRTL } = useLocale();
  const userId = session?.user?.id ?? null;
  const isAdmin = !!profile?.is_admin;
  const [tab, setTab] = useState(tabParam ?? 'itinerary');
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(!!justCreated); // a new outing's first question is who's coming
  const [detailsOpen, setDetailsOpen] = useState(false);
  useEffect(() => { if (tabParam) setTab(tabParam); }, [tabParam]);
  // Desktop keeps the chat open beside the plan, so it is always "visible" there.
  const { isDesktop } = useLayout();
  const chatVisible = isDesktop || tab === 'chat';
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editItem, setEditItem] = useState(null); // stop being edited (slot/day/time)
  const [editNote, setEditNote] = useState('');
  const [editDay, setEditDay] = useState('');
  const [editTime, setEditTime] = useState('');
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  // PlanIt surfaces. All are sheets over the itinerary, so closing one returns you to
  // exactly where you were in the timeline.
  const [sheetStop, setSheetStop] = useState(null);       // { id, page }
  const [whatIfOpen, setWhatIfOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [placement, setPlacement] = useState(null);       // { role, after } awaiting a catalog pick
  const [replyTo, setReplyTo] = useState(null);           // message being replied to
  const composerRef = useRef(null);
  const [actionMsgId, setActionMsgId] = useState(null);   // message whose action row is open
  const { data: itin, isFetched: itinFetched, isError: itinError, offlineSavedAt } = useTripItinerary(session ? tripId : null, session?.user?.id ?? null);
  const trip = itin?.trip;
  const title = trip?.title ?? titleParam ?? '';

  // Your role is what the roster says; the nav param only bridges the first load.
  const myParticipant = itin?.participants?.find((p) => p.userId === userId);
  const effectiveRole = itin ? myParticipant?.role ?? null : myRole ?? null;
  const canEdit = effectiveRole === 'owner' || effectiveRole === 'editor';
  const isOwner = effectiveRole === 'owner';
  const isPublic = !!trip?.isPublic;
  const isPast = trip?.status !== 'live' && !!(trip?.endDate ?? trip?.startDate) && (trip.endDate ?? trip.startDate) < new Date().toLocaleDateString('en-CA');

  const addItem = useAddTripItem(tripId, userId);
  const addItems = useAddTripItems(tripId, userId);
  const removeItem = useRemoveTripItem(tripId);
  const updateItem = useUpdateTripItem(tripId);
  const reorder = useReorderTripItems(tripId);
  const adminDelete = useAdminDeleteTrip(userId);
  const setPublic = useSetTripPublic(tripId, userId);
  const setBudget = useSetTripBudget(tripId, userId);
  const setStatus = useSetTripStatus(tripId, userId);
  const { data: messages = [], hasEarlier, loadEarlier, loadingEarlier } = useTripMessages(tripId);
  const send = useSendTripMessage(tripId, userId);
  const { byItem: altsByItem } = useAlternativesByItem(tripId);
  const planVersion = usePlanVersion(canEdit ? tripId : null);
  const applyChanges = useApplyPlanChanges(tripId);
  const addAlt = useAddAlternative(tripId);
  const toggleReact = useToggleReaction(tripId, userId);
  const pinMsg = usePinMessage(tripId);
  const markRead = useMarkChatRead(tripId, userId);

  // ---- Live Outing Mode ----------------------------------------------------
  // The outing stops being a plan and becomes a thing that is happening. Every state
  // change goes through an RPC (start/check-in/complete/skip/end) rather than a direct
  // update, so two phones driving the same outing cannot disagree about which stop is
  // current — the server owns that decision.
  const isLive = trip?.status === 'live';
  const isCompleted = trip?.status === 'completed';

  // Location tracking is gated on BOTH the outing being live and the viewer being able
  // to drive it. A visitor reading a public live outing gets no permission prompt and no
  // timer, because nothing they can do needs a fix.
  const { coords, status: locationStatus } = useLiveLocation(isLive && canEdit);

  const startOuting = useStartOuting(tripId);
  const checkIn = useCheckInStop(tripId);
  const completeStop = useCompleteStop(tripId);
  const skipStop = useSkipStop(tripId);
  const endOuting = useEndOuting(tripId);
  const { data: presence = [] } = useTripPresence(tripId, isLive);
  const setPresence = useSetPresence(tripId);

  // ---- Outing chat ----------------------------------------------------------
  // Only the roster can write (trip_messages insert policy), and a completed outing's
  // chat is read-only — it is the memory of the day. The composer follows the server's
  // rule instead of offering a Send that would be refused.
  const canChat = !!myParticipant && !isCompleted;
  const { data: chatReads = [], isSuccess: readsLoaded } = useTripChatReads(tripId, !!myParticipant);
  const msgById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const pinned = useMemo(
    () => messages.filter((m) => m.pinnedAt).sort((a, b) => String(b.pinnedAt).localeCompare(String(a.pinnedAt)))[0] ?? null,
    [messages],
  );
  const participantNames = useMemo(
    () => Object.fromEntries((itin?.participants ?? []).map((p) => [p.userId, p.name ?? t('out.explorer')])),
    [itin],
  );
  // "Seen by" sits under my most recent message only, and lists people whose read marker
  // is at or after it. No marker = not listed; silence is never shown as "unread".
  const lastMine = useMemo(() => [...messages].reverse().find((m) => m.userId === userId && !m.isAiResponse) ?? null, [messages, userId]);
  const seenBy = useMemo(() => {
    if (!lastMine) return [];
    return chatReads
      .filter((r) => r.userId !== userId && String(r.lastReadAt) >= String(lastMine.createdAt))
      .map((r) => participantNames[r.userId])
      .filter(Boolean);
  }, [chatReads, lastMine, userId, participantNames]);
  const newestMsgId = messages[messages.length - 1]?.id ?? null;
  // For the Chat tab: what others wrote after my last look. Nothing until my marker has loaded.
  const myRead = chatReads.find((r) => r.userId === userId)?.lastReadAt ?? null;
  const unreadChat = !chatVisible && readsLoaded ? messages.filter((m) => m.userId !== userId && (!myRead || Date.parse(m.createdAt) > Date.parse(myRead))).length : 0;
  const mineList = useMemo(() => messages.map((m) => ({ id: m.id, body: m.body, photoId: m.photoId, mine: m.userId === userId && !m.isAiResponse })), [messages, userId]);
  const x = useComposer({ where: 'trip', meId: userId, to: { tripId }, messages, keys: [['tripMessages', tripId]], enabled: canChat });
  const { typing = [], ping } = useTyping(x.on && chatVisible ? `chat:trip:${tripId}` : null, userId);
  const type = (v) => { setDraft(v); if (!x.edit) ping(v); };
  const typingNames = useMemo(() => new Map(Object.entries(participantNames)), [participantNames]);
  const box = useOutbox((v) => (v.photo ? x.send({ photo: v.photo }) : send.mutateAsync({ body: v.body, askAi: false, replyTo: v.replyTo })), mineList);
  const chat = useChatScroll(messages.length + box.items.length, `${lastMine?.id ?? ''}${box.items.length}`);
  const insets = useSafeAreaInsets();
  // On a phone the conversation gets the room: the photo and the owner's tools step aside.
  const slim = !isDesktop && tab === 'chat';
  const voiceOn = useVoiceAvailable(!!userId && canChat); const voices = useVoiceMeta(messages); const [recording, setRecording] = useState(false);
  const voiceTarget = useMemo(() => ({ tripId }), [tripId]);
  useEffect(() => {
    if (chatVisible && myParticipant && userId && newestMsgId) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatVisible, newestMsgId, !!myParticipant, userId]);

  const myPresence = presence.find((p) => p.userId === userId)?.state ?? null;
  const liveBusy = checkIn.isPending || completeStop.isPending || skipStop.isPending || endOuting.isPending;

  // Every live mutation reports failure. `useLiveMutation` has no onError of its own, so
  // without this a refused complete/skip (a viewer tapping through a stale screen, or a
  // lost connection) did nothing at all and said nothing - a silent failure.
  const liveFail = (k) => (e) => Alert.alert(t(`out.err_${k}`), errorText(e, t));

  const onCheckIn = (stop) => {
    // Coordinates are SENT so the server can measure the distance, and are never stored.
    // An unverified arrival is still recorded — you may check in from anywhere; it simply
    // isn't marked confirmed, the same rule a Live post follows.
    checkIn.mutate({ itemId: stop.id, coords }, {
      onSuccess: (res) => {
        if (!res?.verified && coords) {
          Alert.alert(t('out.checkedIn'), t('out.checkedInUnverified'));
        }
      },
      onError: (e) => Alert.alert(t('out.err_checkIn'), errorText(e, t)),
    });
  };

  const onEndOuting = () => {
    const finish = () => endOuting.mutate(undefined, {
      onSuccess: () => setSummaryOpen(true),
      onError: (e) => Alert.alert(t('out.err_end'), errorText(e, t)),
    });
    const msg = t('out.endQ');
    Alert.alert(t('live.end'), msg, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('live.end'), style: 'destructive', onPress: finish },
    ]);
  };

  // Sharing the day afterwards is the whole point of the loop — the composer is seeded
  // with the outing so the post carries its trip_id (posts.trip_id already exists).
  const onShareOuting = () => {
    setSummaryOpen(false);
    navigation.navigate('ComposeMoment', { tripId, tripTitle: title });
  };

  const openDetail = (kind, id) => { if (kind && id) navigation.navigate('ListingDetail', { id, kind }); };
  const onAddBundle = (items) => addItems.mutate(
    items.map((it, i) => ({ target: { type: it.kind, id: it.id }, note: it.slot_title ?? null, sortOrder: i })),
  );

  // Manual "+ Add stop" from the catalog browser — same trip_items path, no AI.
  const onPickVenue = (venue) => {
    setPickerOpen(false);
    if (!venue?.id) return;
    if (placement) {
      const p = placement; setPlacement(null);
      placeStop({ kind: 'venue', id: venue.id, role: p.role }, p.after, { listing: venue });
      return;
    }
    addItem.mutate({ target: { type: 'venue', id: venue.id }, sortOrder: appendSortOrder() });
  };

  // My Picks: insert + renumber as ONE versioned write, so a placed stop can never land
  // in an ambiguous order or over an edit someone else just made.
  const placeStop = (add, afterId, { onDone, listing } = {}) => {
    const ops = placementOps(itin?.items ?? [], afterId, add);
    // What the plan will look like, shown while the write is in flight (same pure
    // applyOps as What-If). Only what we actually know about the place is shown.
    const { items: preview } = applyOps(itin?.items ?? [], ops, {
      lookupListing: () => (listing ? { title: listing.name ?? listing.title ?? null, coverImageUrl: listing.coverImageUrl ?? null } : null),
    });
    const run = (version) => applyChanges.mutate({ baseVersion: version, ops, preview }, {
      onSuccess: () => { setAddOpen(false); onDone?.(); },
      onError: (e) => Alert.alert(t('out.err_addPlace'), errorText(e, t)),
    });
    if (planVersion.data != null) run(planVersion.data);
    else planVersion.refetch().then((r) => (r.data != null ? run(r.data) : Alert.alert(t('out.err_addPlace'), t('out.checkConn'))));
  };

  const onSubmitCustom = (place, { role, after }) => {
    let clean;
    try { clean = sanitizeCustomPlace(place); } catch (e) { Alert.alert(t('out.addPlace'), errorText(e, t)); return; }
    placeStop({ kind: 'custom', place: clean, role }, after);
  };

  // "Ask Purday" about one stop: a real curator request scoped to that stop. The server
  // resolves the stop itself; the answer arrives in the chat as a card.
  // The text is the user's choice (a quick option or their own words). Quick options
  // deliberately don't embed the stop's name: the curator reads keywords from the whole
  // message, and a name like "Budget Inn" or "Restaurant X" would hijack the path.
  const onAskAboutStop = (stop, ask) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    const body = String(ask ?? '').trim();
    if (!body || send.isPending) return;
    setTab('chat');
    send.mutate(
      { body, askAi: true, itemId: stop.id },
      { onError: (e) => Alert.alert(t('out.err_ask'), errorText(e, t)) },
    );
  };

  // Live capture: the moment attaches to the stop it was taken at — no manual tagging.
  const onCaptureAtStop = (stop) => navigation.navigate('ComposeMoment', {
    tripId, tripTitle: title, tripItemId: stop.id,
    place: stop.kind !== 'custom' && stop.targetId ? { kind: stop.kind, id: stop.targetId, name: stop.title } : null,
    experienceType: stop.state === 'current' && stop.arrivedAt && stop.kind !== 'custom' ? 'live' : 'memory',
  });

  // Reorder within a day group: renumber the whole group so ties (single AI adds
  // default to sort_order 0) can't leave the order ambiguous.
  const moveStop = (list, idx, dir) => {
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    reorder.mutate(next.map((it, i) => ({ id: it.id, sortOrder: i * 10 })));
  };

  const openEdit = (it) => {
    setEditItem(it); setEditNote(it.note ?? ''); setEditDay(it.dayDate ?? ''); setEditTime(it.startTime ?? '');
  };
  const saveEdit = () => {
    if (!editItem) return;
    updateItem.mutate(
      {
        itemId: editItem.id,
        note: editNote.trim() || null,
        dayDate: editDay.trim() || null,
        startTime: normalizeTime(editTime),   // unparseable input clears the time rather than storing junk
      },
      { onSuccess: () => setEditItem(null) },
    );
  };

  // Owner-set budget vs the sum of the stops' per-person prices. Both sides can be
  // absent (no budget set, or venues with no price) — the bar only shows when the
  // owner has actually committed to a number.
  const budgetTotal = Number(trip?.budget) || 0;
  // PlanIt totals: your estimate beats the listed price, skipped/cancelled stops don't
  // count, and unpriced stops are COUNTED as unpriced rather than silently added as 0.
  const totals = useMemo(() => planTotals(itin?.items ?? [], { budget: budgetTotal || null }), [itin, budgetTotal]);
  const conflicts = useMemo(() => scheduleConflicts(itin?.items ?? []), [itin]);
  const conflictIds = useMemo(() => new Set(conflicts.map((c) => c.itemId)), [conflicts]);
  const spent = totals.total;
  const budgetPct = budgetTotal > 0 ? Math.min(100, Math.round((spent / budgetTotal) * 100)) : 0;
  const overBudget = budgetTotal > 0 && spent > budgetTotal;
  const isCancelled = trip?.status === 'cancelled';

  const saveBudget = () => {
    const raw = budgetDraft.trim();
    const value = raw ? Number(raw.replace(/[^\d.]/g, '')) : null;
    if (raw && (!Number.isFinite(value) || value < 0)) return;
    setBudget.mutate({ budget: raw ? value : null, currency: trip?.currency ?? null }, { onSuccess: () => setBudgetOpen(false) });
  };

  const confirmCancelOuting = () => {
    const next = isCancelled ? 'active' : 'cancelled';
    const doIt = () => setStatus.mutate(next, { onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) });
    if (next === 'active') { doIt(); return; }
    const msg = t('out.cancelQ');
    Alert.alert(t('out.cancelOuting'), msg, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('out.markCancelled'), style: 'destructive', onPress: doIt },
    ]);
  };

  // Opening an outing to everyone is explained first; closing it again is not a surprise.
  const changePublic = (v) => {
    const go = () => setPublic.mutate(v, { onError: (e) => Alert.alert(t('err.title'), errorText(e, t)) });
    if (!v) { go(); return; }
    Alert.alert(t('join.openQ'), t('join.openB'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('join.openYes'), onPress: go }]);
  };
  const canInvite = (canEdit || (isPublic && !!myParticipant)) && !isCompleted && !isCancelled && !isPast;

  const confirmDeletePlan = () => {
    const doDelete = () => adminDelete.mutate(tripId, { onSuccess: () => leave(navigation) });
    Alert.alert(t('coordination.deletePlan'), t('coordination.deletePlanConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('coordination.deletePlan'), style: 'destructive', onPress: doDelete },
    ]);
  };

  const qc = useQueryClient();
  // The sheet follows the LIVE row, so a realtime change (a switch by a friend) shows.
  const sheetStopItem = sheetStop ? (itin?.items ?? []).find((it) => it.id === sheetStop.id) ?? null : null;
  const days = useMemo(() => groupByDay(itin?.items ?? []), [itin]);

  // Cinematic hero: the first stop's photo, the outing's date, and its friend count.
  const heroCover = (itin?.items ?? []).find((it) => it.coverImageUrl)?.coverImageUrl ?? null;
  // Other people on the outing. The viewer is not their own friend: solo = no count.
  const friendCount = (itin?.participants ?? []).filter((p) => p.userId !== userId).length;
  // A trip of several days shows them all, not only the day it leaves.
  const heroDay = (ymd, o) => new Date(`${ymd}T00:00:00`).toLocaleDateString(intlLocale(language), o);
  const heroDate = !trip?.startDate ? null : trip.endDate && trip.endDate !== trip.startDate
    ? `${heroDay(trip.startDate, { weekday: 'short', day: 'numeric', month: 'short' })} – ${heroDay(trip.endDate, { weekday: 'short', day: 'numeric', month: 'short' })}`
    : heroDay(trip.startDate, { weekday: 'long', day: 'numeric', month: 'long' });

  // Realtime: one channel per trip. Any INSERT/DELETE on this trip's messages or
  // itinerary invalidates the matching query so human text + AI cards + pinned
  // stops sync across everyone's screens instantly (replaces the old polling).
  // Names for messages applied straight from a realtime event (no refetch needed).
  const namesRef = useRef(participantNames);
  namesRef.current = participantNames;
  useEffect(() => {
    if (!tripId) return undefined;
    // A single PlanIt write fans out into many events (every renumbered stop, plus the
    // plan_version bump on the trip for each row). Invalidating on every one restarted
    // the in-flight refetch each time, so the screen only settled after the storm.
    // Coalesce: one refetch per query, 200 ms after the last event for it.
    const timers = new Map();
    const refresh = (...keys) => keys.forEach((key) => {
      const id = JSON.stringify(key);
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => { timers.delete(id); qc.invalidateQueries({ queryKey: key }); }, 200));
    });
    // Dev diagnostics: channel status, and each event's delivery delay measured from the
    // database commit timestamp. Failures are always reported.
    const seen = (table) => (payload) => {
      if (__DEV__) {
        const lag = payload?.commit_timestamp ? Date.now() - Date.parse(payload.commit_timestamp) : null;
        console.info(`[realtime] trip:${tripId} ${table} ${payload?.eventType ?? ''}${lag != null ? ` +${lag}ms after commit` : ''}`);
      }
    };
    const on = (channel, table, event, filter, handler) => channel.on('postgres_changes', { event, schema: 'public', table, filter },
      (payload) => { seen(table)(payload); handler(payload); });

    const channel = supabase.channel(uniqueTopic(`trip:${tripId}`));
    // A new message (yours, a friend's, or the AI's) is shown from the event itself — the
    // row is complete, only the author's name is looked up from the roster we have.
    on(channel, 'trip_messages', '*', `trip_id=eq.${tripId}`, (payload) => {
      const row = payload?.new;
      if (payload?.eventType === 'INSERT' && row?.id) {
        const names = new Map(Object.entries(namesRef.current ?? {}).map(([id, name]) => [id, { id, name }]));
        const msg = { ...normalizeTripMessage(row, names), reactions: [] };
        qc.setQueryData(['tripMessages', tripId], (old) => ((old ?? []).some((m) => m.id === msg.id) ? old : [...(old ?? []), msg]));
      }
      refresh(['tripMessages', tripId]);
    });
    on(channel, 'trip_items', '*', `trip_id=eq.${tripId}`, () => refresh(['tripItinerary', tripId], ['planVersion', tripId]));
    on(channel, 'trip_participants', '*', `trip_id=eq.${tripId}`, () => refresh(['tripItinerary', tripId]));
    on(channel, 'trip_expenses', '*', `trip_id=eq.${tripId}`, () => refresh(['tripExpenses', tripId]));
    on(channel, 'trip_candidates', '*', `trip_id=eq.${tripId}`, () => refresh(['tripShortlist', tripId]));
    on(channel, 'trip_candidate_votes', '*', `trip_id=eq.${tripId}`, () => refresh(['tripShortlist', tripId]));
    // Live Outing Mode rides the SAME channel rather than opening its own. `collaborative_trips`
    // is filtered on id, not trip_id: starting or ending an outing updates the trip row
    // itself, and without this the person who did not press the button would keep seeing
    // the old state until a manual refetch.
    on(channel, 'collaborative_trips', 'UPDATE', `id=eq.${tripId}`, () => refresh(['tripItinerary', tripId], ['tripCards']));
    on(channel, 'trip_presence', '*', `trip_id=eq.${tripId}`, () => refresh(['tripPresence', tripId]));
    on(channel, 'trip_item_alternatives', '*', `trip_id=eq.${tripId}`, () => refresh(['tripAlternatives', tripId]));
    on(channel, 'trip_message_reactions', '*', `trip_id=eq.${tripId}`, () => refresh(['tripMessages', tripId]));
    on(channel, 'trip_chat_reads', '*', `trip_id=eq.${tripId}`, () => refresh(['tripChatReads', tripId]));
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') { if (__DEV__) console.info(`[realtime] trip:${tripId} SUBSCRIBED`); }
      else console.warn(`[realtime] trip:${tripId} ${status}${err ? `: ${err.message ?? err}` : ''}`);
    });
    return () => { timers.forEach(clearTimeout); supabase.removeChannel(channel); };
  }, [tripId, qc]);

  // Two explicit actions share one composer. Send posts a normal group message
  // (no curator call, no credit spend); Ask AI routes the same text to the curator
  // via ask_ai. onSubmitEditing defaults to Send, so hitting return never spends.
  const submitMessage = (askAi) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    const body = draft.trim();
    if (!askAi && x.photo) { const { photo } = x; x.clear(); box.push({ photo }); }
    if (!body) return;
    if (!askAi && x.edit) { setDraft(''); x.saveEdit(body).then((ok) => { if (!ok) setDraft((cur) => cur || body); }); return; }
    ping('');
    // Clear at once, so anything typed next is a NEW message. Each send has its own
    // promise (mutateAsync), so overlapping sends each finish or fail on their own; a
    // failed one puts its text back in front of whatever has been typed since.
    const reply = replyTo;
    setDraft('');
    setReplyTo(null);
    // Pressing Send/Ask AI moves focus to the button on web; put it back in the box.
    composerRef.current?.focus?.();
    if (!askAi) {
      box.push({ body, replyTo: reply?.id ?? null, onRefused: (e) => {
        if (!e?.code) return false; // didn't get through: it stays in the chat with "Try again"
        setDraft((cur) => (cur.trim() ? `${body} ${cur}` : body)); setReplyTo((cur) => cur ?? reply);
        Alert.alert(t('out.err_send'), errorText(e, t)); return true;
      } });
      return;
    }
    send.mutateAsync({ body, askAi: true, replyTo: reply?.id ?? null }).catch((e) => {
      setDraft((cur) => (cur.trim() ? `${body} ${cur}` : body));
      setReplyTo((cur) => cur ?? reply);
      Alert.alert(t('out.err_send'), errorText(e, t));
    });
  };
  const onSend = () => submitMessage(false);
  const onAskAi = () => submitMessage(true);
  const onAddSuggestion = (p) => {
    if (!p?.kind || !p?.id) return;
    const stop = p.for_item ? (itin?.items ?? []).find((it) => it.id === p.for_item) : null;
    if (stop) {
      // An answer about ONE stop: offer it as that stop's backup (the plan is untouched
      // until they choose to switch) or as an extra stop.
      Alert.alert(p.title ?? t('out.suggestion'), t('out.suggestedAlt', { s: stop.title }), [
        { text: t('out.saveAsPlanB'), onPress: () => addAlt.mutate({ itemId: stop.id, target: { type: p.kind, id: p.id }, rank: altsByItem.get(stop.id)?.length ?? 0 },
          { onSuccess: () => { setTab('itinerary'); setSheetStop({ id: stop.id, page: 'planb' }); }, onError: (e) => Alert.alert(t('out.err_save'), errorText(e, t)) }) },
        { text: t('out.addAsStop'), onPress: () => addItem.mutate({ target: { type: p.kind, id: p.id }, sortOrder: appendSortOrder() }) },
        { text: t('common.cancel'), style: 'cancel' },
      ]);
      return;
    }
    addItem.mutate({ target: { type: p.kind, id: p.id } });
  };
  // ♥ a suggested place: save it to the user's collection (venues only; best-effort).
  const onFavoriteSuggestion = (node, on) => {
    if (!userId) { navigation.navigate('SignIn'); return; }
    if (node?.kind !== 'venue' || !node?.id) return;
    (on ? addSave(userId, 'venue', node.id) : removeSave(userId, 'venue', node.id)).catch(() => {});
  };

  // Swipe (or ✕) to delete a pinned stop. Both call removeItem -> remove_trip_item,
  // the same server path the curator uses for "remove X" messages, so the dropped
  // place is excluded from future suggestions.
  // A stop on the vertical timeline: a rail (dot + connecting line) beside a rich
  // card (photo, slot label, name). Editors can reorder/edit; swipe to delete.
  const stopMeta = (it) => {
    const c = stopCost(it);
    return [
      c.amount != null ? `${formatMoney(c.amount, trip?.currency)}${c.source !== 'listed' ? t('stop.est') : ''}` : null,
      it.durationMins ? t('stop.mins', { n: it.durationMins }) : null,
    ].filter(Boolean).join(' · ') || null;
  };

  const renderStop = (it, list, idx, showTimes) => {
    // A stop still being saved shows "Saving…". Once saved but before its real id has
    // arrived it looks normal, but stays inert — every action needs the id.
    const saving = !!it.isPreview;
    const inert = saving || !!it.awaitingId;
    const first = idx === 0;
    const last = idx === list.length - 1;
    const isEvent = it.kind === 'event';
    const card = (
      <View style={[styles.stopCard, saving && styles.stopSaving]}>
        <Pressable style={styles.stopMain} disabled={inert} onPress={() => setSheetStop({ id: it.id, page: 'main' })}
          accessibilityRole="button" accessibilityLabel={t('out.openStop', { s: it.title ?? '' })}>
          {it.coverImageUrl ? (
            <CoverImage uri={it.coverImageUrl} style={styles.stopThumb} fallbackColor={CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other} />
          ) : (
            <View style={[styles.stopThumb, styles.thumbFallback]}><Icon name={isEvent ? 'calendar' : 'pin'} size={20} color={colors.textMute} /></View>
          )}
          <View style={styles.itemText}>
            {it.note ? <AppText variant="caption" color={colors.accent2} numberOfLines={1}>{it.note}</AppText> : null}
            <AppText variant="bodySemi" numberOfLines={1} style={(it.state === 'skipped' || it.state === 'cancelled') && styles.stopSkipped}>{it.title ?? it.kind}</AppText>
            {/* Where this stop is in the run of the day. Rendered only once the outing
                has actually begun - on a plan every stop is 'upcoming', and labelling
                them all would be noise rather than information. */}
            {stopStateLabel(it, t) ? (
              <AppText variant="caption" color={stopStateColor(it)}>{stopStateLabel(it, t)}</AppText>
            ) : null}
            {saving ? <AppText variant="caption" color={colors.textMute}>{t('out.saving')}</AppText> : null}
            {stopMeta(it) ? <AppText variant="caption" color={colors.textLo} numberOfLines={1}>{stopMeta(it)}</AppText> : null}
            {conflictIds.has(it.id) ? <AppText variant="caption" color={colors.danger}>{t('out.timeClash')}</AppText> : null}
            <StopBadges
              badges={stopBadges(it, { altCount: altsByItem.get(it.id)?.length ?? 0 }).filter((b) => !['completed', 'in_progress', 'skipped', 'cancelled'].includes(b.key))}
              onAction={(a) => setSheetStop({ id: it.id, page: a === 'plan_b' ? 'planb' : 'role' })}
            />
          </View>
        </Pressable>
        {canEdit && !inert ? (
          <View style={styles.itemControls}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t('coordination.moveUp')}: ${it.title ?? ''}`} onPress={() => moveStop(list, idx, -1)} hitSlop={6} disabled={first}>
              <Icon name="chevronUp" size={17} color={first ? colors.textMute : colors.textLo} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${t('coordination.moveDown')}: ${it.title ?? ''}`} onPress={() => moveStop(list, idx, 1)} hitSlop={6} disabled={last}>
              <Icon name="chevronDown" size={17} color={last ? colors.textMute : colors.textLo} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => openEdit(it)} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('common.edit')}><Icon name="edit" size={16} color={colors.textLo} /></TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
    return (
      <View key={it.id} style={styles.timelineRow}>
        {/* Clock column — only rendered for a day that has at least one timed stop, so
            an untimed itinerary keeps its full width. */}
        {showTimes ? (
          <View style={styles.timeCol}>
            {it.startTime
              ? <AppText variant="caption" color={colors.textHi} style={styles.timeText}>{it.startTime}</AppText>
              : <AppText variant="caption" color={colors.textMute} style={styles.timeText}>—</AppText>}
          </View>
        ) : null}
        <View style={styles.rail}>
          <View style={[styles.railDot, it.state === 'current' && styles.railDotCurrent, (it.state === 'completed' || it.state === 'skipped') && styles.railDotDone]} />
          {!last ? <View style={styles.railLine} /> : null}
        </View>
        {canEdit && !inert ? (
          <View style={styles.stopFlex}>
            <SwipeRow renderRightActions={() => (
              <TouchableOpacity style={styles.swipeDelete} onPress={() => removeItem.mutate(it.id)} accessibilityRole="button" accessibilityLabel={t('stop.removeA11y', { s: it.title ?? '' })}><Icon name="trash" size={22} color="#fff" /></TouchableOpacity>
            )}>{card}</SwipeRow>
          </View>
        ) : (
          <View style={styles.stopFlex}>{card}</View>
        )}
      </View>
    );
  };

  const renderMessage = ({ item: m }) => {
    if (m.isAiResponse && m.payload) {
      return (
        <AiSuggestionCard
          message={m}
          canEdit={canEdit}
          onAdd={onAddSuggestion}
          onAddBundle={onAddBundle}
          onOpen={openDetail}
          onFavorite={onFavoriteSuggestion}
          adding={addItem.isPending || addItems.isPending}
        />
      );
    }
    // AI/system status line with no card payload (e.g. "Removed X from the plan.").
    if (m.isAiResponse) {
      return <AppText variant="caption" color={colors.textMute} style={styles.systemMsg}>{m.body}</AppText>;
    }
    const mine = m.userId && m.userId === userId;
    const quoted = m.replyTo ? msgById.get(m.replyTo) : null;
    const open = actionMsgId === m.id;
    return (
      <View style={mine ? styles.msgWrapMine : styles.msgWrapTheirs}>
        <Pressable
          // A press works too: nobody finds a long press with a mouse.
          onPress={canChat ? () => setActionMsgId(open ? null : m.id) : undefined}
          onLongPress={canChat ? () => setActionMsgId(open ? null : m.id) : undefined}
          delayLongPress={300}
          style={[styles.msgRow, mine ? styles.msgMine : styles.msgTheirs]}
          accessibilityHint={canChat ? t('out.msgHint') : undefined}
        >
          {!mine ? <PersonLink userId={m.userId} name={m.author?.name}><AppText variant="caption" color={colors.textLo} style={styles.msgAuthor}>{m.author?.name ?? t('ppl.explorer')}</AppText></PersonLink> : null}
          {m.replyTo ? (
            <View style={[styles.quote, mine && styles.quoteMine]}>
              <AppText variant="caption" color={mine ? colors.onAccent : colors.textLo} numberOfLines={2}>
                {/* The target can be older than the 50 loaded messages; say so rather than guess. */}
                {quoted ? `${quoted.author?.name ?? (quoted.isAiResponse ? t('out.purdayAi') : '—')}: ${quoted.body ?? '…'}` : t('out.earlierMsg')}
              </AppText>
            </View>
          ) : null}
          {m.voiceId ? <VoiceBubble note={voices?.get(m.voiceId)} mine={mine} /> : m.photoId ? <PhotoBubble id={m.photoId} meta={x.shapes?.get(m.photoId)} name={m.author?.name} /> : <AppText variant="body" color={mine ? colors.onAccent : colors.textHi}>{m.body}</AppText>}
          <Edited m={m} mine={mine} />
          {m.pinnedAt ? <AppText variant="caption" color={mine ? colors.onAccent : colors.textMute}>{t('coordination.pinned')}</AppText> : null}
        </Pressable>
        {m.reactions?.length ? (
          <View style={[styles.reactRow, mine && styles.reactRowMine]}>
            {m.reactions.map((r) => (
              <TouchableOpacity accessibilityRole="button" key={r.emoji} disabled={!canChat}
                style={[styles.reactChip, r.mine && styles.reactChipMine]}
                onPress={() => toggleReact.mutate({ messageId: m.id, emoji: r.emoji, on: !r.mine })}
                accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? `, ${t('out.reactMine')}` : ''}`}>
                <AppText variant="caption" color={colors.textHi}>{r.emoji} {r.count}</AppText>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {open ? (
          <View style={[styles.msgActions, mine && styles.reactRowMine]}>
            {CHAT_REACTIONS.map((e) => {
              const had = !!m.reactions?.find((r) => r.emoji === e && r.mine);
              return (
                <TouchableOpacity accessibilityRole="button" key={e} hitSlop={4} style={[styles.reactChip, had && styles.reactChipMine]}
                  onPress={() => { toggleReact.mutate({ messageId: m.id, emoji: e, on: !had }); setActionMsgId(null); }}>
                  <AppText variant="body">{e}</AppText>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity accessibilityRole="button" style={styles.reactChip} onPress={() => { setReplyTo(m); setActionMsgId(null); }}>
              <AppText variant="caption" color={colors.textHi}>{t('out.reply')}</AppText>
            </TouchableOpacity>
            {mine && x.on && !m.payload && canEditNow({ ...m, tripId: null }) ? (
              <TouchableOpacity accessibilityRole="button" style={styles.reactChip} onPress={() => { setActionMsgId(null); setReplyTo(null); x.setEdit(m); setDraft(m.body); }}>
                <AppText variant="caption" color={colors.textHi}>{t('chat.edit')}</AppText>
              </TouchableOpacity>
            ) : null}
            {mine ? (
              <TouchableOpacity accessibilityRole="button" style={styles.reactChip} onPress={() => { setActionMsgId(null); if (m.voiceId) stopVoice(m.voiceId);
                deleteTripMessage(m.id).then(() => { if (m.voiceId) purgeVoice(); if (m.photoId) purgePhotos(); }, (e) => Alert.alert(errorText(e, t))).finally(() => qc.invalidateQueries({ queryKey: ['tripMessages', tripId] })); }}>
                <AppText variant="caption" color={colors.danger}>{t('dm.unsend')}</AppText>
              </TouchableOpacity>
            ) : null}
            {canEdit ? (
              <TouchableOpacity accessibilityRole="button" style={styles.reactChip}
                onPress={() => pinMsg.mutate({ messageId: m.id, pin: !m.pinnedAt }, {
                  onSuccess: () => setActionMsgId(null),
                  onError: (e) => Alert.alert(t('out.err_pin'), errorText(e, t)),
                })}>
                <AppText variant="caption" color={colors.textHi}>{m.pinnedAt ? t('out.unpin') : t('out.pin')}</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
        {mine && lastMine?.id === m.id && seenBy.length ? (
          <AppText variant="caption" color={colors.textMute} style={styles.seenBy}>{t('out.seenBy', { names: seenBy.join(', ') })}</AppText>
        ) : null}
      </View>
    );
  };

  const itinEl = (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.itinContent}>
          {canEdit ? (
            <View style={styles.planActions}>
              <TouchableOpacity style={[styles.addExpBtn, { flex: 1 }]} onPress={() => setAddOpen(true)} accessibilityRole="button">
                <Icon name="plus" size={16} color={colors.accent} />
                <AppText variant="bodySemi" color={colors.accent}>{t('out.addPlace')}</AppText>
              </TouchableOpacity>
              {(itin?.items?.length ?? 0) > 0 && !isCompleted ? (
                <TouchableOpacity style={[styles.addExpBtn, styles.whatIfBtn]} onPress={() => setWhatIfOpen(true)} accessibilityRole="button" accessibilityLabel={t('out.whatIfA11y')}>
                  <Icon name="spark" size={16} color={colors.accent2} />
                  <AppText variant="bodySemi" color={colors.accent2}>{t('out.whatIf')}</AppText>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {(itin?.items?.length ?? 0) > 0 ? (
            <View style={styles.planSummary}>
              <AppText variant="caption" color={colors.textLo}>
                {[
                  totals.stops === 1 ? t('out.stops1') : t('out.stopsN', { n: totals.stops }),
                  totals.completed ? t('out.done', { n: totals.completed }) : null,
                  totals.total > 0 ? t('out.pp', { v: `${totals.isEstimate ? '~' : ''}${formatMoney(totals.total, trip?.currency)}` }) : null,
                  totals.unpriced ? t('out.unpriced', { n: totals.unpriced }) : null,
                  totals.finish ? t('out.endsAt', { t: totals.finish }) : null,
                  totals.mustVisit ? t('out.mustVisit', { n: totals.mustVisit }) : null,
                ].filter(Boolean).join('  ·  ')}
              </AppText>
              {conflicts.slice(0, 2).map((c) => (
                <AppText key={`${c.prevId}:${c.itemId}`} variant="caption" color={colors.danger}>{conflictText(c, t)}</AppText>
              ))}
            </View>
          ) : null}

          {!itin ? <Spinner style={styles.empty} /> : days.length === 0 ? (
            <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('coordination.noItems')}</AppText>
          ) : days.map(([day, items]) => {
            const showTimes = items.some((it) => it.startTime);
            return (
              <View key={day} style={styles.daySection}>
                {day !== '—' ? <AppText variant="heading" color={colors.accent2} style={styles.dayLabel}>{/^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00`).toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) : day}</AppText> : null}
                {items.map((it, idx) => renderStop(it, items, idx, showTimes))}
              </View>
            );
          })}

          {isAdmin ? (
            <TouchableOpacity accessibilityRole="button" style={styles.deletePlanBtn} onPress={confirmDeletePlan} disabled={adminDelete.isPending}>
              {adminDelete.isPending
                ? <ActivityIndicator accessibilityLabel={t('out.loading')} color={colors.danger} />
                : <AppText variant="label" color={colors.danger}>{t('coordination.deletePlan')}</AppText>}
            </TouchableOpacity>
          ) : null}
        </ScrollView>
  );

  const decideEl = (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      {canEdit && friendCount === 0 ? (
        <View style={styles.togetherBox}>
          <AppText variant="bodySemi">{t('ppl.togetherTitle')}</AppText>
          <AppText variant="meta" color={colors.textLo}>{t('ppl.togetherBody')}</AppText>
          <Pressable onPress={() => setInviteOpen(true)} accessibilityRole="button" style={styles.togetherBtn} hitSlop={4}>
            <AppText variant="label" color={colors.accent}>{t('join.inviteT')}</AppText>
          </Pressable>
        </View>
      ) : null}
      <TripShortlistPanel
        tripId={tripId}
        userId={userId}
        participants={itin?.participants ?? []}
        canEdit={canEdit}
        isMember={!!myParticipant}
        plannedIds={(itin?.items ?? []).map((i) => i.targetId).filter(Boolean)}
        onOpen={(it) => navigation.navigate('ListingDetail', { item: it })}
        onFindPlace={() => navigation.navigate('Search')}
      />
      <AroundPlanPanel
        tripId={tripId}
        market={trip?.market ?? null}
        items={itin?.items ?? []}
        isMember={!!myParticipant}
        onOpen={(it) => navigation.navigate('ListingDetail', { item: it })}
      />
    </ScrollView>
  );

  const moneyEl = (
        <TripMoneyPanel
          tripId={tripId}
          participants={itin?.participants ?? []}
          currency={trip?.currency ?? 'DZD'}
          userId={userId}
          canEdit={canEdit}
          isParticipant={!!myParticipant}
        />
  );

  const chatEl = (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
          {pinned ? (
            <View style={styles.pinnedBar}>
              <AppText variant="caption" color={colors.accent2}>{t('coordination.pinned')}</AppText>
              <AppText variant="body" color={colors.textHi} numberOfLines={2}>{pinned.body ?? '…'}</AppText>
            </View>
          ) : null}
          <FlatList
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.chatContent}
            {...chat.props} ListFooterComponent={<Outbox box={box} />}
            ListHeaderComponent={hasEarlier ? (
              <Pressable onPress={loadEarlier} disabled={loadingEarlier} accessibilityRole="button" style={styles.earlierBtn}>
                <AppText variant="label" color={colors.accent2}>{loadingEarlier ? t('out.loadingEarlier') : t('out.loadEarlier')}</AppText>
              </Pressable>
            ) : null}
            ListEmptyComponent={box.items.length ? null : <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('coordination.noMessages')}</AppText>}
          />
          <NewBelow show={chat.below} onPress={() => chat.toEnd(true)} />
          {!canChat ? (
            <AppText variant="caption" color={colors.textMute} style={styles.chatClosed}>
              {isCompleted
                ? t('out.chatEnded')
                : t('out.chatMembersOnly')}
            </AppText>
          ) : null}
          {canChat && replyTo ? (
            <View style={styles.replyBar}>
              <AppText variant="caption" color={colors.textLo} numberOfLines={1} style={{ flex: 1 }}>
                {t('out.replyingTo')} {replyTo.author?.name ?? (replyTo.isAiResponse ? t('out.purdayAi') : '—')}: {replyTo.body ?? '…'}
              </AppText>
              <TouchableOpacity accessibilityRole="button" onPress={() => setReplyTo(null)} hitSlop={8} accessibilityLabel={t('out.cancelReply')}>
                <Icon name="close" size={16} color={colors.textLo} />
              </TouchableOpacity>
            </View>
          ) : null}
          {typing.length ? <View style={styles.replyBar}><Presence typing={typing} names={typingNames} /></View> : null}
          {x.note ? <AppText variant="caption" color={colors.danger} style={styles.replyBar} role="alert">{x.note}</AppText> : null}
          <ComposerNote edit={x.edit} photo={x.photo} onCancel={() => { if (x.edit) setDraft(''); x.clear(); }} />
          <View {...composerData} style={[styles.composer, { paddingBottom: space.md + insets.bottom }, !canChat && styles.hiddenComposer]}>
            {/* While something is being written the box takes the room: attaching comes back after. */}
            {canEdit && !recording && !draft.trim() && !x.photo ? (
              <TouchableOpacity accessibilityRole="button" style={styles.plusBtn} onPress={() => setPickerOpen(true)} accessibilityLabel={t('coordination.addStop')}>
                <Icon name="plus" size={20} color={colors.textLo} />
              </TouchableOpacity>
            ) : null}
            {canChat && !recording && !x.edit && !draft.trim() ? <PlusButton meId={userId} canPhoto={x.photosOn} canOuting={false} onPhoto={x.setPhoto} onError={x.setNote} /> : null}
            {recording ? null : <ComposerInput ref={composerRef} value={draft} onChangeText={type} onSend={onSend} placeholder={t(voiceOn ? 'dm.placeholder' : 'out.askPh')} accessibilityLabel={t('out.askPh')} style={styles.composerInput} />}
            {voiceOn && !draft.trim() && !x.photo && !x.edit ? <VoiceComposer target={voiceTarget} senderId={userId} onActive={setRecording} onSent={() => qc.invalidateQueries({ queryKey: ['tripMessages', tripId] })} /> : null}
            {/* Two deliberate actions: the spark asks the AI curator (spends); the arrow
                posts a plain group message (free). Return defaults to the free Send. */}
            {recording ? null : <><TouchableOpacity {...keepFocus} accessibilityRole="button"
              style={[styles.aiSparkBtn, !draft.trim() && styles.composerDisabled]}
              onPress={onAskAi}
              disabled={!draft.trim()}
              accessibilityLabel={t('coordination.askAi')}
            >
              {send.isPending ? <ActivityIndicator accessibilityLabel={t('out.loading')} color="#fff" size="small" /> : <Icon name="spark" size={18} fill color="#fff" strokeWidth={1.4} />}
            </TouchableOpacity>
            {/* An empty box offers the microphone; Send comes with the first letter. */}
            {voiceOn && !draft.trim() && !x.photo ? null : <TouchableOpacity {...keepFocus} accessibilityRole="button"
              style={[styles.sendBtn, !draft.trim() && !x.photo && styles.composerDisabled]}
              onPress={onSend}
              disabled={!draft.trim() && !x.photo}
              accessibilityLabel={t('out.send')}
            >
              <Icon name="send" size={18} color={colors.onAccent} />
            </TouchableOpacity>}</>}
          </View>
        </KeyboardAvoidingView>
  );

  // Anyone who isn't on the outing (signed out, not joined yet, or just removed) sees its
  // front page with Join, or why it can't be joined. The plan's tools, chat and calls are
  // for people on it.
  if (!session || (itin && !myParticipant)) return <OutingWelcome tripId={tripId} navigation={navigation} />;
  if (itinError && !trip) {
    return (
      <SafeAreaView style={[styles.container, styles.unavailable]} edges={['top', 'left', 'right']}>
        <AppText variant="title" style={{ textAlign: 'center' }}>{t('out.unavailable')}</AppText>
        <AppText variant="body" color={colors.textLo} style={{ textAlign: 'center', maxWidth: 420 }}>
          {t('out.unavailLoad')}
        </AppText>
        <Button label={t('pp.goOutings')} full={false} onPress={() => navigation.navigate('Main', { screen: 'TripsTab' })} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <OfflineBanner savedAt={offlineSavedAt} />
      {/* Cinematic hero — the outing's identity: first-stop photo, title, date, friends. */}
      <View style={[styles.hero, slim && styles.heroSlim]}>
        {heroCover
          ? <Image source={{ uri: imageVariant(heroCover, 'hero') }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          : <LinearGradient colors={[colors.forest, colors.forest]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={[tint(colors.shade, 0.4), tint(colors.shade, 0.1), tint(colors.shade, 0.96)]} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={styles.heroTop}>
          <Pressable onPress={() => leave(navigation)} hitSlop={10} style={styles.heroBtn} accessibilityRole="button" accessibilityLabel={t('ppl.back')}><Icon name="back" size={22} color={colors.onPhoto} /></Pressable>
          {slim ? <AppText variant="bodySemi" color="#fff" numberOfLines={1} style={styles.slimTitle}>{title}</AppText> : <View style={styles.flexGap} />}
          {myParticipant && !isCompleted && !isCancelled && !isPast ? <CallButtons kind="outing" target={tripId} title={title} tint={colors.onPhoto} style={styles.heroCall} /> : null}
          {canInvite && !slim ? (
            <Pressable onPress={() => setInviteOpen(true)} accessibilityRole="button" style={styles.heroInvite} hitSlop={6}>
              <Icon name="plus" size={15} color={colors.onMark} />
              <AppText variant="label" color={colors.onMark}>{t('join.invite')}</AppText>
            </Pressable>
          ) : null}
          {myParticipant ? (
            <Pressable onPress={() => setPeopleOpen(true)} accessibilityRole="button" accessibilityLabel={t('ppl.openA11y', { n: (itin?.participants ?? []).length })} style={styles.heroMembers} hitSlop={6}>
              <Icon name="people" size={15} color={colors.onPhoto} />
              <AppText variant="caption" color="#fff">{(itin?.participants ?? []).length}</AppText>
            </Pressable>
          ) : friendCount ? <View style={styles.heroMembers}><Icon name="people" size={15} color={colors.onPhoto} /><AppText variant="caption" color="#fff">{friendCount}</AppText></View> : <View />}
        </View>
        {slim ? null : <View style={styles.heroBody}>
          {isCancelled ? (
            <View style={styles.heroCancelled}><AppText variant="caption" color="#fff">{t('out.cancelled')}</AppText></View>
          ) : isLive ? (
            <View style={styles.heroLive}><LiveDot size={7} color="#fff" /><AppText variant="caption" color="#fff">{t('out.liveNow')}</AppText></View>
          ) : isCompleted ? (
            <View style={styles.heroDone}><AppText variant="caption" color="#fff">{t('out.completed')}</AppText></View>
          ) : null}
          <AppText variant="display" color="#fff" numberOfLines={2} style={styles.heroTitle}>{title}</AppText>
          {(heroDate || friendCount) ? (
            <AppText variant="label" color="#FFFFFF">
              {[heroDate, friendCount ? t('join.goingN', { n: friendCount + 1 }) : null].filter(Boolean).join('  ·  ')}
            </AppText>
          ) : null}
        </View>}
      </View>

      <SurpriseBanner trip={trip} isOwner={isOwner} />

      {/* What the owner can do with the outing: start it, budget it, share it, cancel it. */}
      {!slim && (budgetTotal > 0 || isOwner || isPublic) ? (
        <View style={styles.controls}>
          {budgetTotal > 0 ? (
            <View style={styles.budget}>
              <View style={styles.metaTop}>
                <AppText variant="label">{t('out.budget')}</AppText>
                <AppText variant="meta" color={overBudget ? colors.danger : colors.textLo}>
                  {totals.isEstimate ? '~' : ''}{Math.round(spent)} / {Math.round(budgetTotal)} {trip?.currency ?? ''}
                  {totals.unpriced ? ` · ${t('out.unpriced', { n: totals.unpriced })}` : ''}
                </AppText>
              </View>
              <View style={styles.budgetTrack}>
                <View style={[styles.budgetFill, { width: `${budgetPct}%` }, overBudget && styles.budgetOver]} />
              </View>
            </View>
          ) : null}
          {isOwner ? (
            <View style={styles.metaActions}>
              {/* Starting is only offered when there is something to start. */}
              {!isCancelled && !isLive && !isCompleted && (itin?.items?.length ?? 0) > 0 ? (
                <Button full={false} label={startOuting.isPending ? t('out.starting') : t('out.start')} onPress={() => startOuting.mutate(undefined, { onError: (e) => Alert.alert(t('out.err_start'), errorText(e, t)) })} disabled={startOuting.isPending} />
              ) : null}
              <Button full={false} variant="secondary" label={budgetTotal > 0 ? t('out.editBudget') : t('out.setBudget')} onPress={() => { setBudgetDraft(budgetTotal > 0 ? String(Math.round(budgetTotal)) : ''); setBudgetOpen(true); }} />
              <Button full={false} variant="secondary" label={t('out.editDetails')} onPress={() => setDetailsOpen(true)} />
              <Pressable onPress={confirmCancelOuting} disabled={setStatus.isPending} accessibilityRole="button" style={styles.quietLink} hitSlop={6}>
                <AppText variant="label" color={isCancelled ? colors.accent2 : colors.danger}>{isCancelled ? t('out.restore') : t('out.cancelOuting')}</AppText>
              </Pressable>
            </View>
          ) : null}
          {isOwner && trip?.isSurprise ? (
            <AppText variant="meta" color={colors.textLo} style={styles.shareRow}>{t('bd.noPublic')}</AppText>
          ) : isOwner ? (
            <View style={styles.shareRow}>
              <View style={{ flex: 1 }}>
                <AppText variant="label">{t('join.openT')}</AppText>
                <AppText variant="meta" color={colors.textLo}>{t(isPublic ? 'join.openOn' : 'join.openOff')}</AppText>
              </View>
              <Switch accessibilityLabel={t('join.openT')} value={isPublic} onValueChange={changePublic} disabled={setPublic.isPending} trackColor={{ true: colors.accent, false: colors.lineStrong }} thumbColor={colors.bgElevated} />
            </View>
          ) : isPublic ? (
            <AppText variant="meta" color={colors.textLo} style={styles.shareRow}>{t('join.openOn')}</AppText>
          ) : null}
        </View>
      ) : null}

      {/* The live dashboard replaces nothing - it sits above the itinerary while the
          outing is happening and disappears the moment it ends. */}
      {isLive && !slim ? (
        <LiveOutingPanel
          trip={trip}
          items={itin?.items ?? []}
          coords={coords}
          locationStatus={locationStatus}
          presence={presence}
          myPresence={myPresence}
          onSetPresence={(state) => setPresence.mutate(state, { onError: liveFail('status') })}
          presenceBusy={setPresence.isPending}
          names={participantNames}
          busy={liveBusy}
          onCheckIn={onCheckIn}
          onNavigate={navigateToStop}
          onComplete={(stop) => completeStop.mutate(stop.id, { onError: liveFail('finishStop') })}
          onSkip={(stop) => skipStop.mutate(stop.id, { onError: liveFail('skipStop') })}
          onEnd={onEndOuting}
          canEdit={canEdit}
          canSetPresence={!!myParticipant}
        />
      ) : null}

      <View style={[styles.tabsWrap, slim && styles.tabsSlim]}>
        <SegmentedTabs
          tabs={[
            { id: 'itinerary', label: t('coordination.itinerary') },
            ...(isDesktop ? [] : [{ id: 'chat', label: unreadChat ? `${t('coordination.chat')} (${unreadChat > 49 ? '49+' : unreadChat})` : t('coordination.chat') }]),
            ...(myParticipant ? [{ id: 'decide', label: t('travel.decideTab') }, { id: 'money', label: t('money.tab') }] : []),
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>

      {isDesktop ? (
        <View style={styles.deskRow}>
          <View style={styles.deskMain}>{tab === 'money' ? moneyEl : tab === 'decide' ? decideEl : itinEl}</View>
          {myParticipant ? <View style={styles.deskChat}>{chatEl}</View> : null}
        </View>
      ) : tab === 'itinerary' ? itinEl : tab === 'money' ? moneyEl : tab === 'decide' ? decideEl : chatEl}

      <InviteSheet visible={inviteOpen && !peopleOpen} justCreated={!!justCreated} tripId={tripId} title={title} isPublic={isPublic} canManage={canEdit}
        onClose={() => { setInviteOpen(false); if (justCreated) navigation.setParams({ justCreated: undefined }); }} />
      {isOwner ? <CreateTripModal visible={detailsOpen} trip={trip} userId={userId} onClose={() => setDetailsOpen(false)} /> : null}
      <PeopleSheet visible={peopleOpen} onClose={() => setPeopleOpen(false)} tripId={tripId} participants={itin?.participants ?? []} exclude={trip?.isSurprise && trip?.honoreeId ? [trip.honoreeId] : undefined}
        userId={userId} myRole={effectiveRole} onInvite={canInvite ? () => { setPeopleOpen(false); setInviteOpen(true); } : null} onLeft={() => { setPeopleOpen(false); qc.invalidateQueries({ queryKey: ['trips', userId] }); leave(navigation); }} />
      <OutingSummarySheet
        visible={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        trip={trip}
        items={itin?.items ?? []}
        onShare={onShareOuting}
      />

      <StopSheet
        visible={!!sheetStop && !!sheetStopItem}
        onClose={() => setSheetStop(null)}
        stop={sheetStopItem}
        items={itin?.items ?? []}
        alternatives={sheetStopItem ? altsByItem.get(sheetStopItem.id) ?? [] : []}
        canEdit={canEdit}
        market={trip?.market ?? null}
        currency={trip?.currency ?? null}
        tripId={tripId}
        isLive={isLive}
        initialPage={sheetStop?.page ?? 'main'}
        onRemove={canEdit ? (st) => removeItem.mutate(st.id, { onSuccess: () => setSheetStop(null), onError: (e) => Alert.alert(t('stop.couldNotRemove'), errorText(e, t)) }) : null}
        onOpenDetail={openDetail}
        onAskAi={onAskAboutStop}
        onCapture={myParticipant ? onCaptureAtStop : null}
      />

      <WhatIfSheet
        visible={whatIfOpen}
        onClose={() => setWhatIfOpen(false)}
        tripId={tripId}
        items={itin?.items ?? []}
        alternativesByItem={altsByItem}
        budget={budgetTotal || null}
        currency={trip?.currency ?? null}
        canEdit={canEdit}
      />

      <AddPlaceSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        items={itin?.items ?? []}
        currency={trip?.currency ?? null}
        busy={applyChanges.isPending}
        onPickCatalog={(p) => { setPlacement(p); setAddOpen(false); setPickerOpen(true); }}
        onSubmitCustom={onSubmitCustom}
      />

      <VenuePickerModal
        visible={pickerOpen}
        onClose={() => { setPickerOpen(false); setPlacement(null); }}
        market={trip?.market ?? null}
        onPick={onPickVenue}
        busy={addItem.isPending}
      />

      <Modal visible={!!editItem} transparent animationType="fade" onRequestClose={() => setEditItem(null)}>
        {/* KeyboardAwareView centers the dialog and lifts it above the keyboard on
            iOS; the nested Pressables give tap-backdrop-to-close while swallowing taps
            on the sheet itself. */}
        <KeyboardAwareView dismissOnTap={false}>
          <Pressable style={styles.editBackdrop} onPress={() => setEditItem(null)}>
            <Pressable style={styles.editSheet} onPress={() => {}}>
          <AppText variant="title">{t('coordination.editStop')}</AppText>
          <AppText variant="body" color={colors.textLo} numberOfLines={1} style={styles.editVenue}>{editItem?.title}</AppText>
          <TextInput
            style={styles.editInput} value={editNote} onChangeText={setEditNote}
            placeholder={t('coordination.slotLabel')} placeholderTextColor={colors.textMute}
          />
          <TextInput
            style={styles.editInput} value={editDay} onChangeText={setEditDay}
            placeholder={t('coordination.dayField')} placeholderTextColor={colors.textMute} autoCapitalize="none"
          />
          <TextInput
            style={styles.editInput} value={editTime} onChangeText={setEditTime}
            placeholder={t('out.timePh')} placeholderTextColor={colors.textMute}
            autoCapitalize="none" keyboardType="numbers-and-punctuation"
          />
          <View style={styles.editBtnRow}>
            <Button label={t('common.cancel')} variant="ghost" full={false} onPress={() => setEditItem(null)} style={styles.editCancel} textColor={colors.textLo} />
            <Button label={t('common.saveChanges')} variant="primary" full={false} loading={updateItem.isPending} onPress={saveEdit} style={styles.editSave} />
          </View>
            </Pressable>
          </Pressable>
        </KeyboardAwareView>
      </Modal>

      <Modal visible={budgetOpen} transparent animationType="fade" onRequestClose={() => setBudgetOpen(false)}>
        <KeyboardAwareView dismissOnTap={false}>
          <Pressable style={styles.editBackdrop} onPress={() => setBudgetOpen(false)}>
            <Pressable style={styles.editSheet} onPress={() => {}}>
              <AppText variant="title">{t('out.budgetTitle')}</AppText>
              <AppText variant="body" color={colors.textLo} style={styles.editVenue}>
                {t('out.budgetHelp')}
              </AppText>
              <TextInput
                style={styles.editInput} value={budgetDraft} onChangeText={setBudgetDraft}
                placeholder={t('out.budgetPh', { c: trip?.currency ?? 'DZD' })} placeholderTextColor={colors.textMute}
                keyboardType="numeric"
              />
              <View style={styles.editBtnRow}>
                <Button label={t('common.cancel')} variant="ghost" full={false} onPress={() => setBudgetOpen(false)} style={styles.editCancel} textColor={colors.textLo} />
                <Button label={t('common.saveChanges')} variant="primary" full={false} loading={setBudget.isPending} onPress={saveBudget} style={styles.editSave} />
              </View>
            </Pressable>
          </Pressable>
        </KeyboardAwareView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  unavailable: { alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  deskRow: { flex: 1, flexDirection: 'row', minHeight: 0 },
  deskMain: { flex: 1, minWidth: 0 },
  deskChat: { width: 400, borderStartWidth: 1, borderStartColor: colors.line, backgroundColor: colors.bgBase },
  planActions: { flexDirection: 'row', gap: space.sm },
  whatIfBtn: { paddingHorizontal: space.md, borderColor: colors.accent2 },
  planSummary: { gap: 4, marginBottom: space.md, paddingHorizontal: 2 },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  back: { fontSize: 28, color: colors.textHi },
  topTitle: { flex: 1, textAlign: 'center' },

  hero: { height: 184, justifyContent: 'flex-end', backgroundColor: colors.bgElevated2 },
  heroTop: { position: 'absolute', top: space.md, left: space.base, right: space.base, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flexGap: { flex: 1 },
  heroSlim: { height: 60 }, slimTitle: { flex: 1, marginHorizontal: space.md }, tabsSlim: { paddingVertical: 0 },
  heroCall: { backgroundColor: colors.glass, borderRadius: 22, marginEnd: space.sm },
  heroBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.glass, alignItems: 'center', justifyContent: 'center' },
  togetherBox: { margin: space.base, paddingVertical: space.base, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, gap: 4 },
  togetherBtn: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  heroInvite: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.mark, borderRadius: radius.sm, minHeight: 36, paddingHorizontal: 12, marginEnd: space.sm },
  heroMembers: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.glass, borderRadius: radius.sm, minHeight: 36, paddingHorizontal: 12 },
  heroBody: { padding: space.base, gap: 3 },
  heroTitle: { fontSize: 30, lineHeight: 34 },

  tabsWrap: { padding: space.md },
  empty: { textAlign: 'center', marginTop: space.xxl },
  itinContent: { padding: space.base, paddingBottom: space.huge },
  publicRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, marginBottom: space.base },
  publicHint: { marginTop: 2 },
  daySection: { marginBottom: space.lg },
  dayLabel: { marginBottom: space.sm },
  itemWrap: { borderRadius: radius.md, overflow: 'hidden', marginBottom: space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: 46, height: 46, borderRadius: radius.sm, backgroundColor: colors.bgElevated2 },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  thumbGlyph: { fontSize: 18 },
  itemText: { flex: 1 },
  itemNote: { marginTop: 2 },
  itemControls: { flexDirection: 'row', alignItems: 'center', gap: space.base },
  ctrl: { fontSize: 15 },
  addStopBtn: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, minHeight: 50, justifyContent: 'center', alignItems: 'center', marginBottom: space.base },
  addExpBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, minHeight: 50, marginBottom: space.lg },

  heroCancelled: { alignSelf: 'flex-start', backgroundColor: colors.danger, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8, marginBottom: 6 },
  metaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  budgetTrack: { height: 7, borderRadius: 4, backgroundColor: colors.bgElevated2, overflow: 'hidden' },
  budgetFill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  budgetOver: { backgroundColor: colors.danger },
  controls: { marginHorizontal: space.base, marginTop: space.base, gap: space.md },
  budget: { gap: 6 },
  metaActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  quietLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  heroLive: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.live, borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 10, marginBottom: 6 },
  heroDone: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 10, marginBottom: 6 },
  stopSkipped: { textDecorationLine: 'line-through', color: colors.textMute },
  railDotCurrent: { backgroundColor: colors.accent, transform: [{ scale: 1.4 }] },
  railDotDone: { backgroundColor: colors.success },

  // Vertical timeline: an optional clock column, then a rail (dot + connecting line)
  // beside each stop card.
  timelineRow: { flexDirection: 'row', alignItems: 'stretch' },
  timeCol: { width: 46, paddingTop: 20, alignItems: 'flex-end', paddingEnd: space.xs },
  timeText: { fontVariant: ['tabular-nums'] },
  rail: { width: 22, alignItems: 'center' },
  railDot: { width: 12, height: 12, borderRadius: 1, borderWidth: 3, borderColor: colors.accent, backgroundColor: colors.bgBase, marginTop: 24 },
  railLine: { width: 2, flex: 1, backgroundColor: colors.accent, marginTop: 2, marginBottom: -space.sm },
  stopFlex: { flex: 1, marginBottom: space.sm, borderRadius: radius.md, overflow: 'hidden' },
  stopCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  stopMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  stopThumb: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.bgElevated2 },
  deletePlanBtn: { marginTop: space.sm, paddingVertical: space.base, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  editBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: tint(colors.shade, 0.6) },
  editSheet: { ...fitSheet, marginHorizontal: space.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.lg },
  editVenue: { marginTop: 2, marginBottom: space.base },
  editInput: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgBase, paddingVertical: 11, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, marginBottom: space.sm },
  editBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, marginTop: space.xs },
  editCancel: { paddingHorizontal: space.base },
  editSave: { minWidth: 120 },
  swipeDelete: { backgroundColor: colors.danger, justifyContent: 'center', alignItems: 'center', width: 64 },
  swipeDeleteText: { fontSize: 20 },
  systemMsg: { alignSelf: 'center', fontStyle: 'italic', textAlign: 'center', marginVertical: 6, paddingHorizontal: space.base },
  chatContent: { padding: space.base },
  earlierBtn: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingHorizontal: space.md, marginBottom: space.sm },
  msgRow: { maxWidth: '82%', borderRadius: radius.md, paddingVertical: 9, paddingHorizontal: 13, marginVertical: 4 },
  msgMine: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  msgTheirs: { alignSelf: 'flex-start', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  msgAuthor: { marginBottom: 2 },
  stopSaving: { opacity: 0.6 },
  msgWrapMine: { alignSelf: 'stretch', alignItems: 'flex-end' },
  msgWrapTheirs: { alignSelf: 'stretch', alignItems: 'flex-start' },
  quote: { borderStartWidth: 2, borderStartColor: colors.line, paddingStart: 8, marginBottom: 4, opacity: 0.85 },
  quoteMine: { borderStartColor: colors.onAccent },
  reactRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -2, marginBottom: 2 },
  reactRowMine: { justifyContent: 'flex-end' },
  reactChip: { minHeight: 32, minWidth: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  reactChipMine: { borderColor: colors.accent },
  msgActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 4, maxWidth: '92%' },
  seenBy: { marginTop: 2, marginBottom: 4 },
  pinnedBar: { paddingVertical: space.sm, paddingHorizontal: space.base, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: colors.bgElevated },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, paddingTop: space.sm, backgroundColor: colors.bgBase, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  chatClosed: { textAlign: 'center', padding: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  hiddenComposer: { display: 'none' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, backgroundColor: colors.bgBase },
  composerInput: { borderRadius: radius.md, paddingHorizontal: 12 },
  sendBtn: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  plusBtn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  aiSparkBtn: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.accent2, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 18 },
  askAiBtn: { height: 44, borderRadius: radius.sm, backgroundColor: colors.accent2, paddingHorizontal: 14, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  askAiInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  composerDisabled: { opacity: 0.4 },
});
