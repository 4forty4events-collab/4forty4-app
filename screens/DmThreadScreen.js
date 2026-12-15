import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, TextInput, Pressable, FlatList, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useSession } from '../providers/SessionProvider';
import { useThread, useSendMessage, useMarkThreadRead } from '../lib/social/hooks';
import { AppText, colors, space, radius, fonts } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { useMessagePermission, useSendMessageRequest } from '../lib/social/tagHooks';
import { useMarket } from '../providers/MarketProvider';

// Lightweight 1:1 DM thread. Reached from "Ask about this" on an experience, a story
// reply, or a message notification (route 'DmThread', params { otherUserId, otherName,
// origin }). Marks the other person's messages read on focus.
//
// `origin` is what makes this Purday rather than a messenger: a conversation begun from
// a specific experience carries that experience with it, and the server lets it through
// unconditionally. A cold opener with no origin needs earned explorer status, and the
// database says no if it isn't there — we surface that refusal as progress, not an error.
export default function DmThreadScreen({ navigation, route }) {
  const { session } = useSession();
  const meId = session?.user?.id ?? null;
  const otherUserId = route?.params?.otherUserId ?? null;
  const otherName = route?.params?.otherName || 'Chat';
  const origin = route?.params?.origin ?? null;  // { postId, placeName } | null

  const { data: messages = [], isLoading } = useThread(meId, otherUserId);
  const send = useSendMessage(meId, otherUserId);
  const markRead = useMarkThreadRead();
  // Opening from an experience seeds the obvious question, so the conversation starts
  // where it should — about the place, not "hey".
  const [draft, setDraft] = useState(() => (origin?.placeName ? `How was ${origin.placeName}?` : ''));
  const [locked, setLocked] = useState(null);
  const [safetyOpen, setSafetyOpen] = useState(false);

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

  // Mark the incoming side read whenever the screen is focused (and after new arrivals).
  useFocusEffect(useCallback(() => {
    if (meId && otherUserId) markRead.mutate({ meId, otherId: otherUserId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meId, otherUserId, messages.length]));

  useEffect(() => {
    if (messages.length) requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true }));
  }, [messages.length]);

  const submitRequest = () => {
    const body = draft.trim();
    if (!body || !otherUserId) return;
    setDraft('');
    setLocked(null);
    sendRequest.mutate({ userId: otherUserId, body }, {
      onSuccess: () => setLocked(
        'Request sent. They will see it in their message requests - you can send one message until they accept.',
      ),
      onError: (e) => {
        setDraft(body);
        const msg = String(e?.message ?? '');
        setLocked(
          e?.code === '42901' || msg.includes('too many requests')
            ? 'You have sent a lot of requests today. Try again tomorrow.'
            : msg || 'Could not send that request.',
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
          setLocked('This conversation is unavailable.');
        } else if (e?.code === '42901' || msg.includes('too many new people')) {
          setLocked('You are messaging a lot of new people right now. Try again in a little while.');
        } else if (e?.code === '42501' || msg.includes('Explorer Chat is locked')) {
          setLocked('Explorer Chat is locked. Share a verified experience or finish an outing, then you can start conversations from anywhere.');
        }
      },
    });
  };

  const renderItem = ({ item }) => (
    <View style={[styles.row, item.mine ? styles.rowMine : styles.rowTheirs]}>
      <View style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        {(item.storyId || item.postId) ? (
          <AppText variant="caption" color={item.mine ? 'rgba(11,18,32,0.6)' : colors.textMute} style={styles.storyTag}>
            {item.postId ? 'About an experience' : 'Replying to a story'}
          </AppText>
        ) : null}
        <AppText variant="body" color={item.mine ? colors.onAccent : colors.textHi}>{item.body}</AppText>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAwareView style={styles.flex}>
        <View style={styles.header}>
          {route?.params?.embedded ? <View style={{ width: 12 }} /> : <Pressable onPress={() => navigation.goBack()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back"><AppText variant="label" color={colors.textHi}>‹ Back</AppText></Pressable>}
          <AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{otherName}</AppText>
          {otherUserId && otherUserId !== meId ? (
            <Pressable onPress={() => setSafetyOpen(true)} hitSlop={12} style={styles.headerAction}
              accessibilityRole="button" accessibilityLabel="Mute, block or report this person">
              <Icon name="more" size={20} color={colors.textLo} />
            </Pressable>
          ) : <View style={{ width: 40 }} />}
        </View>

        {/* Where this conversation came from — kept visible so it never reads as a cold DM. */}
        {origin?.placeName ? (
          <View style={styles.originBar}>
            <Icon name="pin" size={13} color={colors.accent2} />
            <AppText variant="caption" color={colors.textLo} numberOfLines={1} style={styles.originText}>
              About their experience at {origin.placeName}
            </AppText>
          </View>
        ) : null}

        {locked ? (
          <View style={styles.lockedBar}>
            <AppText variant="caption" color={colors.textLo} style={styles.lockedText}>{locked}</AppText>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" color={colors.accent} /></View>
        ) : messages.length === 0 ? (
          <View style={styles.center}>
            <AppText variant="body" color={colors.textLo} style={styles.emptyText}>No messages yet.</AppText>
            <AppText variant="label" color={colors.textMute} style={styles.emptyText}>
              {origin?.placeName ? 'Ask them about the place.' : 'Say hello and plan something.'}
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
          onBlocked={() => navigation.goBack()}
        />

        {mode === 'request' ? (
          <View style={styles.requestBar}>
            <AppText variant="caption" color={colors.textLo} style={styles.requestText}>
              You can send one message request. It waits in their requests until they
              accept - it does not reach their inbox.
            </AppText>
            {/* Only rendered when the server actually returned a shared fact. */}
            {perm?.context ? (
              <AppText variant="caption" color={colors.accent2} style={styles.requestText}>
                {perm.context}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {mode === 'refused' ? (
          <View style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
            <AppText variant="label" color={colors.textLo} style={styles.refusedText}>
              {perm?.reason === 'not_accepting'
                ? 'This explorer is not accepting message requests.'
                : perm?.reason === 'no_shared_context'
                  ? 'You can message this explorer once you have shared an outing or a place.'
                  : perm?.reason === 'already_requested'
                    ? 'Your request is waiting for them to respond.'
                    : 'This conversation is unavailable.'}
            </AppText>
          </View>
        ) : (
        <View style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={mode === 'request' ? 'Introduce yourself…' : 'Message…'}
            placeholderTextColor={colors.textMute}
            multiline
            maxLength={1000}
            onSubmitEditing={submit}
          />
          <Pressable accessibilityRole="button"
            style={[styles.sendBtn, (!draft.trim() || send.isPending) && styles.sendBtnOff]}
            onPress={submit}
            disabled={!draft.trim() || send.isPending}
            accessibilityLabel="Send message"
          >
            {(send.isPending || sendRequest.isPending)
              ? <ActivityIndicator accessibilityLabel="Loading" color={colors.onAccent} size="small" />
              : <Icon name="send" size={18} color={colors.onAccent} />}
          </Pressable>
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
  headerTitle: { flex: 1, textAlign: 'center' },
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
  originBar: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space.base, marginTop: space.sm, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  originText: { flex: 1 },
  lockedBar: { marginHorizontal: space.base, marginTop: space.sm, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  lockedText: { lineHeight: 18 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, padding: space.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, maxHeight: 120, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendBtnOff: { opacity: 0.5 },
});
