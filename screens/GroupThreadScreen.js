import React, { useCallback, useEffect, useRef, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TextInput, Pressable, ScrollView, StyleSheet, Alert } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useSession } from '../providers/SessionProvider';
import { useLocale } from '../providers/LocaleProvider';
import { AppText, colors, space, radius, TAP } from '../lib/theme';
import { SignInNeeded } from '../components/common/SignInNeeded';
import { PersonLink } from '../components/common/PersonLink';
import { Icon } from '../components/ui/Icon';
import { Sheet } from '../components/ui/Sheet';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';
import { Avatar, timeAgo } from '../components/social/PostCard';
import { useQueryClient } from '@tanstack/react-query';
import { CallButtons } from '../components/calls/CallButtons';
import { VoiceBubble } from '../components/voice/VoiceBubble';
import { VoiceComposer } from '../components/voice/VoiceComposer';
import { useVoiceAvailable, useVoiceMeta } from '../lib/voice/hooks';
import { purgeVoice } from '../lib/voice/voiceRepository';
import { stop as stopVoice } from '../lib/voice/player';
import { errorText } from '../lib/i18n/errors';
import {
  useGroup, useGroupMessages, useSendGroupMessage, useUnsendGroupMessage, useMarkGroupRead,
  useAddGroupMembers, useRemoveGroupMember, useLeaveGroup, useRenameGroup, useSetGroupRole, useTransferGroupOwnership,
  useSetGroupMuted, useAddablePeople,
} from '../lib/social/groupHooks';

// A group conversation. Membership, roles and every change are enforced server-side
// (migration 20261225180000); this screen only offers what the viewer's role allows.
export default function GroupThreadScreen({ navigation, route }) {
  const { groupId } = route?.params ?? {};
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const { session, loading: sessionLoading } = useSession();
  const meId = session?.user?.id ?? null;
  const { data: group, isLoading: groupLoading } = useGroup(groupId);
  const { data: messages = [], isLoading } = useGroupMessages(groupId, meId);
  const send = useSendGroupMessage();
  const unsend = useUnsendGroupMessage();
  const markRead = useMarkGroupRead();
  const voiceOn = useVoiceAvailable(!!meId);
  const voices = useVoiceMeta(messages);
  const [recording, setRecording] = useState(false);
  const qc = useQueryClient();
  const voiceSent = () => { qc.invalidateQueries({ queryKey: ['groupMessages', groupId] }); qc.invalidateQueries({ queryKey: ['myGroups'] }); };
  const [draft, setDraft] = useState('');
  const [picked, setPicked] = useState(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  const names = new Map((group?.members ?? []).map((m) => [m.user_id, m.name]));
  const lastId = messages[messages.length - 1]?.id;
  useFocusEffect(useCallback(() => {
    if (groupId && meId) markRead.mutate({ groupId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, meId, lastId]));
  useEffect(() => { if (messages.length) requestAnimationFrame(() => listRef.current?.scrollToEnd?.({ animated: true })); }, [messages.length]);

  const submit = () => {
    const body = draft.trim();
    if (!body || !meId) return;
    setDraft(''); setError(null);
    send.mutate({ groupId, senderId: meId, body }, { onError: (e) => { setDraft(body); setError(errorText(e, t)); } });
  };

  if (!groupLoading && !group) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo}>{t('grp.gone')}</AppText>
          <Button label={t('common.back')} full={false} variant="secondary" onPress={() => leave(navigation)} />
        </View>
      </SafeAreaView>
    );
  }

  const renderItem = ({ item: m, index }) => {
    const prev = messages[index - 1];
    const showName = !m.mine && prev?.senderId !== m.senderId;
    return (
      <View style={[styles.row, m.mine ? styles.rowMine : styles.rowTheirs]}>
        {showName ? <PersonLink userId={m.senderId} name={names.get(m.senderId)}><AppText variant="caption" color={colors.textLo} style={styles.author}>{names.get(m.senderId) ?? t('dm.someone')}</AppText></PersonLink> : null}
        <Pressable onPress={m.mine ? () => setPicked((p) => (p === m.id ? null : m.id)) : undefined} accessibilityRole={m.mine && !m.voiceId ? 'button' : undefined}
          style={[styles.bubble, m.mine ? styles.bubbleMine : styles.bubbleTheirs]}>
          {m.voiceId
            ? <VoiceBubble note={voices?.get(m.voiceId)} mine={m.mine} />
            : <AppText variant="body" color={m.mine ? colors.onAccent : colors.textHi}>{m.body}</AppText>}
        </Pressable>
        {picked === m.id ? (
          <Pressable style={TAP} accessibilityRole="button" onPress={() => { setPicked(null); unsend.mutate({ id: m.id, groupId }, { onSuccess: () => { if (m.voiceId) { stopVoice(m.voiceId); purgeVoice(); } } }); }}>
            <AppText variant="caption" color={colors.danger}>{t('dm.unsend')}</AppText>
          </Pressable>
        ) : null}
        <AppText variant="caption" color={colors.textMute}>{timeAgo(m.createdAt, t)}</AppText>
      </View>
    );
  };

  if (!meId && !sessionLoading) return <SignInNeeded navigation={navigation} text={t('dm.signedOut')} />;
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <Pressable style={TAP} onPress={() => leave(navigation)} accessibilityRole="button" accessibilityLabel={t('ppl.back')}>
          <Icon name="back" size={24} color={colors.textHi} />
        </Pressable>
        <Pressable style={styles.titleBtn} onPress={() => setInfoOpen(true)} accessibilityRole="button" accessibilityLabel={t('grp.info')}>
          <AppText variant="heading" numberOfLines={1}>{group?.name ?? ''}</AppText>
          <AppText variant="caption" color={colors.textLo}>{t('grp.memberN', { n: group?.members?.length ?? 0 })}</AppText>
        </Pressable>
        {group ? <CallButtons kind="group" target={group.id} title={group.name} /> : null}
        <Pressable style={TAP} onPress={() => setInfoOpen(true)} accessibilityRole="button" accessibilityLabel={t('grp.info')}>
          <Icon name="people" size={22} color={colors.textHi} />
        </Pressable>
      </View>

      {isLoading ? <View style={styles.center}><Spinner size="large" color={colors.accent} /></View> : (
        <FlatList ref={listRef} data={messages} keyExtractor={(m) => m.id} renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<View style={styles.center}><AppText variant="meta" color={colors.textLo}>{t('grp.empty')}</AppText></View>} />
      )}

      {error ? <AppText variant="caption" color={colors.danger} style={styles.error}>{error}</AppText> : null}
      <View style={[styles.composer, { paddingBottom: space.base + insets.bottom }]}>
        {recording ? null : <TextInput style={styles.input} value={draft} onChangeText={setDraft} placeholder={t('dm.placeholder')}
          placeholderTextColor={colors.textMute} multiline maxLength={2000} accessibilityLabel={t('dm.placeholder')} />}
        {voiceOn && !draft.trim() ? <VoiceComposer target={{ groupId }} senderId={meId} onSent={voiceSent} onActive={setRecording} /> : null}
        {recording ? null : <Pressable accessibilityRole="button" accessibilityLabel={t('dm.send')} onPress={submit} disabled={!draft.trim() || send.isPending}
          style={[styles.sendBtn, (!draft.trim() || send.isPending) && styles.sendOff]}>
          <Icon name="send" size={18} color={colors.onAccent} />
        </Pressable>}
      </View>

      <GroupInfoSheet visible={infoOpen} onClose={() => setInfoOpen(false)} group={group} meId={meId}
        onLeft={() => { setInfoOpen(false); leave(navigation); }} />
    </SafeAreaView>
  );
}

function GroupInfoSheet({ visible, onClose, group, meId, onLeft }) {
  const { t } = useLocale();
  const me = group?.members?.find((m) => m.user_id === meId);
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const isOwner = me?.role === 'owner';
  const [name, setName] = useState(group?.name ?? '');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (visible) { setName(group?.name ?? ''); setAdding(false); setError(null); } }, [visible, group?.name]);
  const rename = useRenameGroup(); const remove = useRemoveGroupMember(); const leave = useLeaveGroup();
  const role = useSetGroupRole(); const mute = useSetGroupMuted(); const add = useAddGroupMembers();
  const transfer = useTransferGroupOwnership();
  const { data: people = [] } = useAddablePeople(meId, visible && adding);
  const inGroup = new Set((group?.members ?? []).map((m) => m.user_id));
  const fail = (e) => setError(errorText(e, t));
  if (!group) return null;

  const confirmLeave = () => Alert.alert(t('grp.leaveQ'), t('grp.leaveBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('grp.leave'), style: 'destructive', onPress: () => leave.mutate({ groupId: group.id }, { onSuccess: onLeft, onError: fail }) },
  ]);

  // Handing over is deliberate and confirmed: the owner becomes an admin.
  const confirmTransfer = (m) => Alert.alert(t('grp.makeOwnerQ', { name: m.name ?? '' }), t('grp.makeOwnerBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('grp.makeOwner'), onPress: () => transfer.mutate({ groupId: group.id, userId: m.user_id }, { onError: fail }) },
  ]);

  return (
    <Sheet visible={visible} onClose={onClose} title={t('grp.info')}>
      <ScrollView style={{ maxHeight: 520 }}>
        {isAdmin ? (
          <View style={styles.renameRow}>
            <TextInput style={[styles.input, { flex: 1 }]} value={name} onChangeText={setName} maxLength={60} accessibilityLabel={t('grp.name')} />
            <Button label={t('grp.rename')} full={false} variant="secondary" disabled={!name.trim() || name.trim() === group.name}
              onPress={() => rename.mutate({ groupId: group.id, name: name.trim() }, { onError: fail })} />
          </View>
        ) : null}
        <Pressable style={styles.infoRow} accessibilityRole="switch" aria-checked={!!me?.muted}
          onPress={() => mute.mutate({ groupId: group.id, muted: !me?.muted }, { onError: fail })}>
          <Icon name="bell" size={18} color={colors.textHi} />
          <AppText variant="body" style={{ flex: 1 }}>{t('grp.mute')}</AppText>
          <AppText variant="label" color={colors.accent2}>{me?.muted ? t('grp.on') : t('grp.off')}</AppText>
        </Pressable>

        <AppText variant="label" color={colors.textLo} style={styles.section}>{t('grp.memberN', { n: group.members.length })}</AppText>
        {group.members.map((m) => (
          <View key={m.user_id} style={styles.infoRow}>
            <PersonLink userId={m.user_id} name={m.name} onLeave={onClose} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Avatar url={m.avatarUrl} name={m.name} size={32} />
            <AppText variant="body" style={{ flex: 1 }} numberOfLines={1}>{m.user_id === meId ? t('grp.you') : (m.name ?? t('dm.someone'))}</AppText>
            </PersonLink>
            {m.role !== 'member' ? <AppText variant="caption" color={colors.textLo}>{t(`grp.${m.role}`)}</AppText> : null}
            {isOwner && m.user_id !== meId ? (
              <Pressable style={TAP} accessibilityRole="button" onPress={() => role.mutate({ groupId: group.id, userId: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' }, { onError: fail })}>
                <AppText variant="caption" color={colors.accent2}>{m.role === 'admin' ? t('grp.unadmin') : t('grp.makeAdmin')}</AppText>
              </Pressable>
            ) : null}
            {isOwner && m.user_id !== meId ? (
              <Pressable style={TAP} accessibilityRole="button" accessibilityLabel={t('grp.makeOwnerX', { name: m.name ?? '' })} onPress={() => confirmTransfer(m)}>
                <AppText variant="caption" color={colors.accent2}>{t('grp.makeOwner')}</AppText>
              </Pressable>
            ) : null}
            {isAdmin && m.user_id !== meId && m.role !== 'owner' && !(me.role === 'admin' && m.role === 'admin') ? (
              <Pressable style={TAP} accessibilityRole="button" accessibilityLabel={t('grp.removeX', { name: m.name ?? '' })}
                onPress={() => remove.mutate({ groupId: group.id, userId: m.user_id }, { onError: fail })}>
                <Icon name="close" size={16} color={colors.textLo} />
              </Pressable>
            ) : null}
          </View>
        ))}

        {isAdmin ? (adding ? (
          <View>
            <AppText variant="label" color={colors.textLo} style={styles.section}>{t('grp.addWho')}</AppText>
            {people.filter((p) => !inGroup.has(p.id)).map((p) => (
              <Pressable key={p.id} style={styles.infoRow} accessibilityRole="button" accessibilityLabel={p.full_name}
                onPress={() => add.mutate({ groupId: group.id, memberIds: [p.id] }, { onError: fail })}>
                <Avatar url={p.avatar_url} name={p.full_name} size={32} />
                <AppText variant="body" style={{ flex: 1 }}>{p.full_name}</AppText>
                <Icon name="plus" size={16} color={colors.accent2} />
              </Pressable>
            ))}
            {people.filter((p) => !inGroup.has(p.id)).length === 0 ? <AppText variant="meta" color={colors.textLo}>{t('grp.noneToAdd')}</AppText> : null}
          </View>
        ) : (
          <Pressable style={styles.infoRow} accessibilityRole="button" onPress={() => setAdding(true)}>
            <Icon name="plus" size={18} color={colors.accent2} />
            <AppText variant="body" color={colors.accent2}>{t('grp.add')}</AppText>
          </Pressable>
        )) : null}

        {error ? <AppText variant="caption" color={colors.danger}>{error}</AppText> : null}
        <Pressable style={[styles.infoRow, { marginTop: space.md }]} accessibilityRole="button" onPress={confirmLeave}>
          <Icon name="back" size={18} color={colors.danger} />
          <AppText variant="body" color={colors.danger}>{t('grp.leave')}</AppText>
        </Pressable>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: space.md },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  titleBtn: { flex: 1, alignItems: 'center' },
  list: { padding: space.base, gap: space.sm, flexGrow: 1 },
  row: { maxWidth: '82%', gap: 2 },
  rowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  rowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  author: { marginStart: space.sm },
  bubble: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.lg },
  bubbleMine: { backgroundColor: colors.accent },
  bubbleTheirs: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  error: { paddingHorizontal: space.base },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.base, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, color: colors.textHi, backgroundColor: colors.bgElevated },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
  renameRow: { flexDirection: 'row', gap: space.sm, alignItems: 'center', marginBottom: space.sm },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, paddingVertical: space.xs },
  section: { marginTop: space.md, marginBottom: space.xs },
});
