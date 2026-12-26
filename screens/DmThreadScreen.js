import React, { useCallback, useEffect, useRef, useState } from 'react';
import { leave } from '../lib/leave';
import { View, TextInput, Pressable, FlatList, Alert, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useSession } from '../providers/SessionProvider';
import { contextText } from '../lib/social/context';
import { PersonLink } from '../components/common/PersonLink';
import { SignInNeeded } from '../components/common/SignInNeeded';
import { usePublicProfile, useThread, useSendMessage, useMarkThreadRead, useDeleteMessage, useSharedCards } from '../lib/social/hooks';
import { CoverImage } from '../components/ui/CoverImage';
import { AppText, colors, space, radius, fonts, tint } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { useMessagePermission, useSendMessageRequest } from '../lib/social/tagHooks';
import { useMarket } from '../providers/MarketProvider';
import { Spinner } from '../components/ui/Spinner';
import { CallButtons } from '../components/calls/CallButtons';
import { VoiceBubble } from '../components/voice/VoiceBubble';
import { VoiceComposer } from '../components/voice/VoiceComposer';
import { useVoiceAvailable, useVoiceMeta } from '../lib/voice/hooks';
import { purgeVoice } from '../lib/voice/voiceRepository';
import { stop as stopVoice } from '../lib/voice/player';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale } from '../providers/LocaleProvider';

// Lightweight 1:1 DM thread. Reached from "Ask about this" on an experience, a story
// reply, or a message notification (route 'DmThread', params { otherUserId, otherName,
// origin }). Marks the other person's messages read on focus.
//
// `origin` is what makes this Purday rather than a messenger: a conversation begun from
// a specific experience carries that experience with it, and the server lets it through
// unconditionally. A cold opener with no origin needs earned explorer status, and the
// database says no if it isn't there — we surface that refusal as progress, not an error.
export default function DmThreadScreen({ navigation, route }) {
  const { session, loading: sessionLoading } = useSession();
  const { t } = useLocale();
  const meId = session?.user?.id ?? null;
  const otherUserId = route?.params?.otherUserId ?? null;
  const { data: other } = usePublicProfile(otherUserId);
  const otherName = other?.full_name || route?.params?.otherName || t('dm.chat');
  const origin = route?.params?.origin ?? null;  // { postId, placeName } | null

  const { data: messages = [], isLoading } = useThread(meId, otherUserId);
  const send = useSendMessage(meId, otherUserId);
  const markRead = useMarkThreadRead();
  const unsend = useDeleteMessage(meId, otherUserId);
  const { data: cards } = useSharedCards(messages);
  // Voice needs an existing conversation: a recording is never someone's first contact.
  const voiceOn = useVoiceAvailable(!!meId) && messages.length > 0;
  const voices = useVoiceMeta(messages);
  const [recording, setRecording] = useState(false);
  const qc = useQueryClient();
  const voiceSent = () => { qc.invalidateQueries({ queryKey: ['dmThread', meId, otherUserId] }); qc.invalidateQueries({ queryKey: ['conversations', meId] }); };
  // Opening from an experience seeds the obvious question, so the conversation starts
  // where it should — about the place, not "hey".
  const [draft, setDraft] = useState(() => (route?.params?.draft ? String(route.params.draft) : origin?.placeName ? t('dm.howWas', { place: origin.placeName }) : ''));
  const [locked, setLocked] = useState(null);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [picked, setPicked] = useState(null); // my message whose actions are showing

  // The permission ladder, answered by the server. This decides which affordance to draw;
  // it is not what enforces anything - every path below is refused server-side too if it
  // should not have been offered.
  //
  // Only consulted when the thread is EMPTY. An existing conversation is 'allowed' by
  // definition, and asking again on every open would be a request per thread view.
  const { data: perm } = useMessagePermission(otherUserId, !isLoading && messages.length === 0);
  const sendRequest = useSendMessageRequest();
  const mode = messages.length > 0 ? 'allowed' : (perm?.state ?? 'allowed');
  const listRef = useRef(null);
  const insets = useSafeAreaInsets();
  const { market } = useMarket();

  // Mark the incoming side read whenever the screen is focused (and after new arrivals),
  // but only when something is actually unread: opening a thread used to send the same
  // update twice (before and after the messages loaded) even with nothing to mark.
  const unreadIncoming = messages.some((m) => !m.mine && !m.readAt);
  useFocusEffect(useCallback(() => {
    if (meId && otherUserId && unreadIncoming) markRead.mutate({ meId, otherId: otherUserId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId, otherUserId, unreadIncoming, messages.length]));

  useEffect(() => {
    if (messages.length) requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
  }, [messages.length]);

  // "Request sent, waiting" is only true while the thread is empty: once the request is
  // accepted its message lands here, and the banner must go.
  useEffect(() => {
    if (messages.length > 0) setLocked((l) => (l === t('dm.reqSent') ? null : l));
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Showing Unsend under the newest message adds a row below the fold: bring it into view.
  useEffect(() => {
    if (picked && picked === messages[messages.length - 1]?.id) requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
  }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitRequest = () => {
    const body = draft.trim();
    if (!body || !otherUserId) return;
    setDraft('');
    setLocked(null);
    sendRequest.mutate({ userId: otherUserId, body }, {
      onSuccess: () => setLocked(
        t('dm.reqSent'),
      ),
      onError: (e) => {
        setDraft(body);
        const msg = String(e?.message ?? '');
        setLocked(
          e?.code === '42901' || msg.includes('too many requests')
            ? t('dm.tooManyReq')
            : t('dm.reqFail'),
        );
      },
    });
  };

  const submit = () => {
    if (mode === 'request') { submitRequest(); return; }
    const body = draft.trim();
    if (!body || !meId || !otherUserId) return;
    setDraft('');
    setLocked(null);
    // The origin only rides the FIRST message — after that the thread exists and the
    // gate lets replies through on its own.
    const postId = messages.length === 0 ? origin?.postId ?? null : null;
    send.mutate({ body, postId }, {
      onError: (e) => {
        setDraft(body);
        // Three different server refusals now share this path, and they mean very
        // different things to the person typing. Check the specific ones first —
        // both the block guard and the explorer gate raise 42501, so the code alone
        // cannot tell them apart.
        const msg = String(e?.message ?? '');
        if (msg.includes('This conversation is unavailable')) {
          // A block, in whichever direction. Deliberately not phrased as "you were
          // blocked": the person on the other side may be the one who blocked, and
          // confirming that is exactly what a determined harasser is fishing for.
          setLocked(t('dm.unavailable'));
        } else if (e?.code === '42901' || msg.includes('too many new people')) {
          setLocked(t('dm.tooManyNew'));
        } else if (e?.code === '42501' || msg.includes('Explorer Chat is locked')) {
          setLocked(t('dm.locked'));
        } else {
          // The draft is back in the box; say why, instead of failing silently.
          setLocked(t('dm.sendFail'));
        }
      },
    });
  };

  if (!meId && !sessionLoading) return <SignInNeeded navigation={navigation} text={t('dm.signedOut')} />;

  // Unsend is the sender's alone (enforced by RLS); long-press opens the confirm.
  const confirmUnsend = (m) => {
    if (!m.mine) return;
    Alert.alert(t('dm.unsendTitle'), t('dm.unsendBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('dm.unsend'), style: 'destructive', onPress: () => unsend.mutate(m.id, { onSuccess: () => { setPicked(null); if (m.voiceId) { stopVoice(m.voiceId); purgeVoice(); } }, onError: () => setLocked(t('dm.unsendFail')) }) },
    ]);
  };

  const openCard = (card) => navigation.navigate('ListingDetail', { kind: card.kind, id: card.id }); // loads the full listing by id

  // A shared place/event renders as a tappable card. If the listing has since been removed
  // (the link is cleared server-side) or hasn't loaded, nothing is drawn rather than a
  // placeholder pretending to be a place.
  const sharedCard = (item) => {
    const key = item.venueId ? `venue:${item.venueId}` : item.eventId ? `event:${item.eventId}` : null;
    const card = key ? cards?.get(key) : null;
    if (!card) return null;
    return (
      <Pressable onPress={() => openCard(card)} accessibilityRole="link" accessibilityLabel={t('dm.openShared', { title: card.title })}
        style={({ pressed, hovered }) => [styles.card, (pressed || hovered) && styles.cardOn]}>
        {/* No photo on file: a plain icon tile, never the title squeezed into 52px. */}
        {card.coverImageUrl
          ? <CoverImage uri={card.coverImageUrl} style={styles.cardImg} />
          : <View style={[styles.cardImg, styles.cardIcon]}><Icon name={card.kind === 'event' ? 'calendar' : 'pin'} size={20} color={colors.textLo} /></View>}
        <View style={styles.cardText}>
          <AppText variant="caption" color={colors.textMute}>{card.kind === 'event' ? t('dm.sharedEvent') : t('dm.sharedPlace')}</AppText>
          <AppText variant="bodySemi" color={colors.textHi} numberOfLines={2}>{card.title}</AppText>
          {card.sub ? <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{card.sub}</AppText> : null}
        </View>
      </Pressable>
    );
  };

  // Read receipt: only under the newest message I sent, from its real read_at. "Seen"
  // means the other person opened the thread after it arrived; until then it is "Sent".
  let lastMineId = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) { if (messages[i].mine) { lastMineId = messages[i].id; break; } }

  const renderItem = ({ item }) => (
    <View>
    <View style={[styles.row, item.mine ? styles.rowMine : styles.rowTheirs]}>
      {/* Tap (or click) my own message to show its Unsend action; press-and-hold goes
          straight to the confirmation. A mouse user would never find a long-press alone. */}
      <Pressable onPress={item.mine ? () => setPicked((p) => (p === item.id ? null : item.id)) : undefined}
        onLongPress={item.mine ? () => confirmUnsend(item) : undefined} delayLongPress={400}
        accessibilityActions={item.mine ? [{ name: 'unsend', label: t('dm.unsend') }] : undefined}
        onAccessibilityAction={item.mine ? (e) => { if (e.nativeEvent.actionName === 'unsend') confirmUnsend(item); } : undefined}
        style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        {(item.storyId || item.postId) ? (
          <AppText variant="caption" color={item.mine ? tint(colors.shade, 0.6) : colors.textMute} style={styles.storyTag}>
            {item.postId ? t('dm.aboutExp') : t('dm.replyStory')}
          </AppText>
        ) : null}
        {sharedCard(item)}
        {item.voiceId
          ? <VoiceBubble note={voices?.get(item.voiceId)} mine={item.mine} />
          : <AppText variant="body" color={item.mine ? colors.onAccent : colors.textHi}>{item.body}</AppText>}
      </Pressable>
    </View>
    {item.mine && picked === item.id ? (
      <Pressable onPress={() => confirmUnsend(item)} accessibilityRole="button" hitSlop={8} style={styles.unsendBtn}>
        <AppText variant="label" color={colors.danger}>{t('dm.unsend')}</AppText>
      </Pressable>
    ) : null}
    {item.id === lastMineId ? (
      <AppText variant="caption" color={colors.textMute} style={styles.receipt} accessibilityLiveRegion="polite">
        {item.readAt ? t('dm.receiptSeen') : t('dm.receiptSent')}
      </AppText>
    ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAwareView style={styles.flex}>
        <View style={styles.header}>
          {route?.params?.embedded ? <View style={{ width: 12 }} /> : <Pressable onPress={() => leave(navigation)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('ppl.back')}><AppText variant="label" color={colors.textHi}>‹ {t('common.back')}</AppText></Pressable>}
          <PersonLink userId={otherUserId} name={otherName} style={{ flex: 1 }}><AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{otherName}</AppText></PersonLink>
          <CallButtons kind="direct" target={otherUserId !== meId ? otherUserId : null} title={otherName} />
          {otherUserId && otherUserId !== meId ? (
            <Pressable onPress={() => setSafetyOpen(true)} hitSlop={12} style={styles.headerAction}
              accessibilityRole="button" accessibilityLabel={t('dm.safetyA11y')}>
              <Icon name="more" size={20} color={colors.textLo} />
            </Pressable>
          ) : <View style={{ width: 40 }} />}
        </View>

        {/* Where this conversation came from — kept visible so it never reads as a cold DM. */}
        {origin?.placeName ? (
          <View style={styles.originBar}>
            <Icon name="pin" size={13} color={colors.accent2} />
            <AppText variant="caption" color={colors.textLo} numberOfLines={1} style={styles.originText}>
              {t('dm.aboutAt', { place: origin.placeName })}
            </AppText>
          </View>
        ) : null}

        {locked ? (
          <View style={styles.lockedBar}>
            <AppText variant="caption" color={colors.textLo} style={styles.lockedText}>{locked}</AppText>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.center}><Spinner color={colors.accent} /></View>
        ) : messages.length === 0 ? (
          <View style={styles.center}>
            <AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('dm.none')}</AppText>
            <AppText variant="meta" color={colors.textMute} style={styles.emptyText}>
              {mode === 'refused' ? '' : origin?.placeName ? t('dm.askPlace') : t('dm.sayHello')}
            </AppText>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={() => listRef.current?.scrollToEnd?.({ animated: false })}
          />
        )}

        <PersonSafetySheet
          visible={safetyOpen}
          onClose={() => setSafetyOpen(false)}
          userId={otherUserId}
          name={otherName}
          market={market}
          /* Blocking from inside a thread has to leave the thread: the RLS policy hides
             every message in it the moment the block lands, so staying here would show
             an empty screen with a composer that cannot send. */
          onBlocked={() => leave(navigation)}
        />

        {mode === 'request' ? (
          <View style={styles.requestBar}>
            <AppText variant="caption" color={colors.textLo} style={styles.requestText}>
              {t('dm.oneReq')}
            </AppText>
            {/* Only rendered when the server actually returned a shared fact. */}
            {perm?.context ? (
              <AppText variant="caption" color={colors.accent2} style={styles.requestText}>
                {contextText(perm.context, t, true)}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {mode === 'refused' ? (
          <View style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
            <AppText variant="meta" color={colors.textLo} style={styles.refusedText}>
              {perm?.reason === 'not_accepting'
                ? t('dm.notAccepting')
                : perm?.reason === 'no_shared_context'
                  ? t('dm.noShared')
                  : perm?.reason === 'already_requested'
                    ? t('dm.waiting')
                    : t('dm.unavailable')}
            </AppText>
          </View>
        ) : (
        <View style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
          {recording ? null : <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={mode === 'request' ? t('dm.introduce') : t('dm.placeholder')}
            placeholderTextColor={colors.textMute}
            multiline
            maxLength={1000}
            onSubmitEditing={submit}
          />}
          {voiceOn && !draft.trim() ? <VoiceComposer target={{ peerId: otherUserId }} senderId={meId} onSent={voiceSent} onActive={setRecording} /> : null}
          {recording ? null : <Pressable accessibilityRole="button"
            style={[styles.sendBtn, (!draft.trim() || send.isPending) && styles.sendBtnOff]}
            onPress={submit}
            disabled={!draft.trim() || send.isPending}
            accessibilityLabel={t('dm.send')}
          >
            {(send.isPending || sendRequest.isPending)
              ? <Spinner color={colors.onAccent} size="small" />
              : <Icon name="send" size={18} color={colors.onAccent} />}
          </Pressable>}
        </View>
        )}
      </KeyboardAwareView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  headerTitle: { textAlign: 'center' },
  headerAction: { width: 40, alignItems: 'flex-end' },
  requestBar: { paddingHorizontal: space.base, paddingVertical: space.sm, gap: 3, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  requestText: { lineHeight: 16 },
  refusedText: { flex: 1, textAlign: 'center', lineHeight: 18 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  emptyText: { textAlign: 'center' },
  listContent: { padding: space.base, gap: space.sm },
  row: { flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14 },
  bubbleMine: { backgroundColor: colors.accent, borderBottomRightRadius: radius.sm },
  bubbleTheirs: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: radius.sm },
  storyTag: { marginBottom: 3 },
  unsendBtn: { alignSelf: 'flex-end', marginTop: 4, marginEnd: 4, paddingVertical: 4, paddingHorizontal: 8 },
  receipt: { textAlign: 'right', marginTop: 3, marginEnd: 4 },
  card: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: 8, marginBottom: 8, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, minWidth: 220 },
  cardOn: { borderColor: colors.accent },
  cardImg: { width: 52, height: 52, borderRadius: radius.sm },
  cardIcon: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  cardText: { flex: 1, gap: 1 },
  originBar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space.base, marginTop: space.sm, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  originText: { flex: 1 },
  lockedBar: { marginHorizontal: space.base, marginTop: space.sm, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  lockedText: { lineHeight: 18 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, maxHeight: 120, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendBtnOff: { opacity: 0.5 },
});
