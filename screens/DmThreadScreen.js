import React, { useCallback, useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import { View, Pressable, FlatList, Alert, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useSession } from '../providers/SessionProvider';
import { contextText } from '../lib/social/context';
import { PersonLink } from '../components/common/PersonLink';
import { SignInNeeded } from '../components/common/SignInNeeded';
import { usePublicProfile, useThread, useSendMessage, useMarkThreadRead, useDeleteMessage, useSharedCards } from '../lib/social/hooks';
import { SharedCard } from '../components/chat/SharedCard';
import { AppText, colors, space, radius, tint } from '../lib/theme';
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { canCall } from '../lib/calls/callsRepository';
import { ComposerInput, SendButton, useChatScroll, NewBelow, useOutbox, Outbox, composerData } from '../components/chat/Composer';
import { useComposer } from '../lib/chat/useComposer';
import { dmTopic, useIsOnline, useTyping } from '../lib/chat/live';
import { purgePhotos } from '../lib/chat/photos';
import { ComposerNote, Edited, hasCard, MessageActions, MoreButton, OnlineAsk, OutingBubble, PhotoBubble, PlusButton, Presence, Quote } from '../components/chat/Extras';
import { useSettings, useUpdateSettings } from '../lib/profile/hooks';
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
  const lastMineIs = [...messages].reverse().find((m) => m.mine)?.id ?? null;
  const x = useComposer({ where: 'direct', meId, to: { peerId: otherUserId }, messages, keys: [['dmThread', meId, otherUserId], ['conversations', meId]] });
  const box = useOutbox((v) => (v.photo ? x.send({ photo: v.photo }) : send.mutateAsync({ body: v.body, postId: v.postId, replyTo: v.replyTo })), messages);
  const chat = useChatScroll(messages.length + box.items.length, `${lastMineIs}${box.items.length}`);
  // Calls: they have written to me, or accepted my request. Anyone can see that for themselves.
  const theyWrote = messages.some((m) => !m.mine);
  const { data: canRing } = useQuery({ queryKey: ['canCall', otherUserId, messages.length], queryFn: () => canCall(otherUserId), enabled: !!meId && !!otherUserId && !isLoading && !theyWrote, staleTime: 30_000 });
  // Both have written: only then can either see typing, or (if both said yes) that the other is here.
  const talking = x.on && theyWrote && messages.some((m) => m.mine);
  const { data: settings } = useSettings(meId); const saveSettings = useUpdateSettings(meId);
  const { typing, ping } = useTyping(talking ? dmTopic(meId, otherUserId) : null, meId);
  const online = useIsOnline(otherUserId, talking && settings?.showOnline === true);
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

  // "Request sent, waiting" is only true while the thread is empty: once the request is
  // accepted its message lands here, and the banner must go.
  useEffect(() => {
    if (messages.length > 0) setLocked((l) => (l === t('dm.reqSent') ? null : l));
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Showing Unsend under the newest message adds a row below the fold: bring it into view.
  useEffect(() => {
    if (picked && picked === messages[messages.length - 1]?.id) requestAnimationFrame(() => chat.toEnd(true));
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

  const type = (v) => { setDraft(v); if (!x.edit) ping(v); };
  const startEdit = (m) => { setPicked(null); x.setEdit(m); setDraft(m.body); };
  const cancelNote = () => { if (x.edit) setDraft(''); x.clear(); };
  const submit = async () => {
    if (mode === 'request') { submitRequest(); return; }
    const body = draft.trim();
    if (x.photo) { const { photo } = x; x.clear(); box.push({ photo }); if (!body) return; }
    if (!body || !meId || !otherUserId) return;
    if (x.edit) { setDraft(''); if (!await x.saveEdit(body)) setDraft((cur) => cur || body); return; }
    const replyTo = x.reply?.id ?? null; x.clear(); ping('');
    setDraft('');
    setLocked(null);
    // The origin only rides the FIRST message — after that the thread exists and the
    // gate lets replies through on its own.
    const postId = messages.length === 0 ? origin?.postId ?? null : null;
    // A refusal goes back into the box with its reason; a message that just didn't get
    // through stays in the conversation with "Try again".
    const refused = (text) => { setDraft((cur) => (cur.trim() ? `${body} ${cur}` : body)); setLocked(text); return true; };
    box.push({ body, postId, replyTo, onRefused: (e) => {
      const msg = String(e?.message ?? '');
      // A block, in whichever direction. Deliberately not phrased as "you were blocked": the
      // person on the other side may be the one who blocked, and confirming that is exactly
      // what a determined harasser is fishing for. Checked first: the explorer gate shares
      // its code (42501).
      if (msg.includes('This conversation is unavailable')) return refused(t('dm.unavailable'));
      if (e?.code === '42901' || msg.includes('too many new people')) return refused(t('dm.tooManyNew'));
      if (e?.code === '42501' || msg.includes('Explorer Chat is locked')) return refused(t('dm.locked'));
      return false;
    } });
  };

  if (!meId && !sessionLoading) return <SignInNeeded navigation={navigation} text={t('dm.signedOut')} />;

  // Unsend is the sender's alone (enforced by RLS); long-press opens the confirm.
  const confirmUnsend = (m) => {
    if (!m.mine) return;
    Alert.alert(t('dm.unsendTitle'), t('dm.unsendBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('dm.unsend'), style: 'destructive', onPress: () => unsend.mutate(m.id, { onSuccess: () => { setPicked(null); if (m.voiceId) { stopVoice(m.voiceId); purgeVoice(); } if (m.photoId) purgePhotos(); }, onError: () => setLocked(t('dm.unsendFail')) }) },
    ]);
  };

  // Read receipt: only under the newest message I sent, from its real read_at. "Seen"
  // means the other person opened the thread after it arrived; until then it is "Sent".
  let lastMineId = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) { if (messages[i].mine) { lastMineId = messages[i].id; break; } }

  const renderItem = ({ item }) => (
    <View>
    <View style={[styles.row, item.mine ? styles.rowMine : styles.rowTheirs]}>
      {item.mine && x.on && hasCard(item) ? <MoreButton onPress={() => setPicked((p) => (p === item.id ? null : item.id))} /> : null}
      {/* Tap (or click) my own message to show its Unsend action; press-and-hold goes
          straight to the confirmation. A mouse user would never find a long-press alone. */}
      <Pressable onPress={item.mine || x.on ? () => setPicked((p) => (p === item.id ? null : item.id)) : undefined}
        onLongPress={item.mine ? () => confirmUnsend(item) : undefined} delayLongPress={400}
        accessibilityActions={item.mine ? [{ name: 'unsend', label: t('dm.unsend') }] : undefined}
        onAccessibilityAction={item.mine ? (e) => { if (e.nativeEvent.actionName === 'unsend') confirmUnsend(item); } : undefined}
        style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubbleTheirs, (item.photoId || item.tripId) && styles.bubbleCard]}>
        {(item.storyId || item.postId) ? (
          <AppText variant="caption" color={item.mine ? tint(colors.shade, 0.6) : colors.textMute} style={styles.storyTag}>
            {item.postId ? t('dm.aboutExp') : t('dm.replyStory')}
          </AppText>
        ) : null}
        {item.replyTo ? <Quote m={x.byId.get(item.replyTo)} mine={item.mine} name={x.byId.get(item.replyTo)?.mine ? t('grp.you') : otherName} /> : null}
        <SharedCard m={item} cards={cards} navigation={navigation} />
        {item.voiceId
          ? <VoiceBubble note={voices?.get(item.voiceId)} mine={item.mine} />
          : item.photoId ? <PhotoBubble id={item.photoId} meta={x.shapes?.get(item.photoId)} name={item.mine ? t('grp.you') : otherName} />
          : item.tripId ? <OutingBubble m={item} meId={meId} navigation={navigation} />
          : <AppText variant="body" color={item.mine ? colors.onAccent : colors.textHi}>{item.body}</AppText>}
        <Edited m={item} mine={item.mine} />
      </Pressable>
      {!item.mine && x.on && hasCard(item) ? <MoreButton onPress={() => setPicked((p) => (p === item.id ? null : item.id))} /> : null}
    </View>
    {picked === item.id && x.on && mode === 'allowed' ? (
      <MessageActions m={item} mine={item.mine} onReply={() => { setPicked(null); x.setReply(item); }} onEdit={() => startEdit(item)} onUnsend={() => confirmUnsend(item)} />
    ) : item.mine && picked === item.id ? (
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
          <PersonLink userId={otherUserId} name={otherName} style={{ flex: 1 }}><AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{otherName}</AppText><View style={{ alignItems: 'center', minHeight: talking ? 17 : 0 }}><Presence typing={typing} online={online} /></View></PersonLink>
          {mode === 'refused' ? null : <CallButtons kind="direct" target={otherUserId !== meId ? otherUserId : null} title={otherName}
            ready={isLoading || theyWrote || canRing !== false} onNotReady={() => setLocked(t('call.notYet', { name: otherName }))} />}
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

        {talking && settings?.showOnline === null ? <OnlineAsk onAnswer={(yes) => saveSettings.mutate({ showOnline: yes })} /> : null}
        {x.note ? <View style={styles.lockedBar} role="alert"><AppText variant="caption" color={colors.danger}>{x.note}</AppText></View> : null}
        {locked ? (
          <View style={styles.lockedBar}>
            <AppText variant="caption" color={colors.textLo} style={styles.lockedText}>{locked}</AppText>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.center}><Spinner color={colors.accent} /></View>
        ) : messages.length === 0 && !box.items.length ? (
          <View style={styles.center}>
            <AppText variant="body" color={colors.textLo} style={styles.emptyText}>{t('dm.none')}</AppText>
            <AppText variant="meta" color={colors.textMute} style={styles.emptyText}>
              {mode === 'refused' ? '' : origin?.placeName ? t('dm.askPlace') : t('dm.sayHello')}
            </AppText>
          </View>
        ) : (
          <FlatList
            {...chat.props} ListFooterComponent={<Outbox box={box} />}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
          />
        )}

        <NewBelow show={chat.below} onPress={() => chat.toEnd(true)} />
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
        <>
        <ComposerNote reply={x.reply} replyName={x.reply?.mine ? t('grp.you') : otherName} edit={x.edit} photo={x.photo} onCancel={cancelNote} />
        <View {...composerData} style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
          {recording || x.edit || mode !== 'allowed' ? null : <PlusButton meId={meId} canPhoto={x.photosOn && (theyWrote || canRing === true)} canOuting={x.on && messages.length > 0} onPhoto={x.setPhoto} onOuting={x.sendOuting} onError={x.setNote} />}
          {recording ? null : <ComposerInput focusOn={x.reply?.id ?? x.edit?.id} value={draft} onChangeText={type} onSend={submit} maxLength={1000}
            placeholder={mode === 'request' ? t('dm.introduce') : t('dm.placeholder')} accessibilityLabel={mode === 'request' ? t('dm.introduce') : t('dm.placeholder')} />}
          {voiceOn && !draft.trim() && !x.photo && !x.edit ? <VoiceComposer target={{ peerId: otherUserId }} senderId={meId} onSent={voiceSent} onActive={setRecording} /> : null}
          {recording ? null : <SendButton onPress={submit} disabled={(!draft.trim() && !x.photo) || sendRequest.isPending} busy={sendRequest.isPending} />}
        </View>
        </>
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
  row: { flexDirection: 'row', alignItems: 'center' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14 },
  bubbleMine: { backgroundColor: colors.accent, borderBottomRightRadius: radius.sm },
  bubbleTheirs: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderBottomLeftRadius: radius.sm },
  bubbleCard: { paddingVertical: 5, paddingHorizontal: 5 },
  storyTag: { marginBottom: 3 },
  unsendBtn: { alignSelf: 'flex-end', marginTop: 4, marginEnd: 4, paddingVertical: 4, paddingHorizontal: 8 },
  receipt: { textAlign: 'right', marginTop: 3, marginEnd: 4 },
  originBar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space.base, marginTop: space.sm, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  originText: { flex: 1 },
  lockedBar: { marginHorizontal: space.base, marginTop: space.sm, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  lockedText: { lineHeight: 18 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
