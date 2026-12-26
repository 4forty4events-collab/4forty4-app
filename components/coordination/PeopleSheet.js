// Who's on this outing. The link is how most people join; owners and editors can also add
// someone who follows them straight away (they are told, and can leave). The owner can let
// people edit the plan, or remove them.
import React, { useMemo, useState } from 'react';
import { View, Pressable, StyleSheet, ActivityIndicator, Alert, Switch } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sheet } from '../ui/Sheet';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Avatar } from '../social/PostCard';
import { FollowToggle } from '../social/FollowToggle';
import { PersonLink } from '../common/PersonLink';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { useFollowList } from '../../lib/social/hooks';
import { useHiddenUserIds } from '../../lib/safety/hooks';
import { fetchChatMuted, setChatMuted, addParticipant, removeParticipant, setParticipantRole } from '../../lib/coordination/coordinationRepository';

const EMPTY = [];

export function PeopleSheet({ visible, onClose, tripId, participants = [], userId, myRole, onLeft, onInvite, exclude = EMPTY }) {
  const { t } = useLocale();
  const qc = useQueryClient();
  const canAdd = myRole === 'owner' || myRole === 'editor';
  const isOwner = myRole === 'owner';
  const followers = useFollowList(visible && canAdd ? userId : null, 'followers');
  const { data: hidden } = useHiddenUserIds(visible && canAdd);
  const [err, setErr] = useState(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });

  const add = useMutation({ mutationFn: (uid) => addParticipant(tripId, uid, 'viewer'), onSuccess: refresh, onError: (e) => setErr(errorText(e, t)) });
  const remove = useMutation({ mutationFn: (uid) => removeParticipant(tripId, uid), onSuccess: (_d, uid) => { refresh(); if (uid === userId) onLeft?.(); }, onError: (e) => setErr(errorText(e, t)) });

  const role = useMutation({ mutationFn: ([uid, r]) => setParticipantRole(tripId, uid, r), onSuccess: refresh, onError: (e) => setErr(errorText(e, t)) });
  const ask = (title, body, label, go) => Alert.alert(title, body, [{ text: t('common.cancel'), style: 'cancel' }, { text: label, style: 'destructive', onPress: go }]);

  const member = participants.some((p) => p.userId === userId);
  const muted = useQuery({ queryKey: ['chatMuted', tripId, userId], queryFn: () => fetchChatMuted(tripId), enabled: visible && member, retry: false });
  const mute = useMutation({ mutationFn: (on) => setChatMuted(tripId, userId, on), onSuccess: () => qc.invalidateQueries({ queryKey: ['chatMuted', tripId, userId] }), onError: (e) => setErr(errorText(e, t)) });
  const onTrip = useMemo(() => new Set(participants.map((p) => p.userId)), [participants]);
  const candidates = useMemo(() => {
    const h = hidden instanceof Set ? hidden : new Set(hidden ?? []);
    return (followers.data ?? []).filter((f) => !onTrip.has(f.id) && !h.has(f.id) && !exclude.includes(f.id));
  }, [followers.data, hidden, onTrip, exclude]);

  const roleText = (r) => t(`ppl.role_${r}`);
  return (
    <Sheet visible={visible} onClose={onClose} title={t('ppl.title')}>
      {onInvite ? <Button label={t('join.inviteT')} icon="plus" onPress={onInvite} style={styles.note} /> : null}
      {member && muted.isSuccess ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}><AppText variant="bodySemi">{t('ppl.muteChat')}</AppText><AppText variant="caption" color={colors.textLo}>{t('ppl.muteChatSub')}</AppText></View>
          <Switch accessibilityLabel={t('ppl.muteChat')} value={mute.isPending ? mute.variables : muted.data} onValueChange={(v) => mute.mutate(v)} disabled={mute.isPending} trackColor={{ true: colors.accent, false: colors.lineStrong }} thumbColor={colors.bgElevated} />
        </View>
      ) : null}
      <View style={styles.list}>
        {participants.map((p) => (
          <View key={p.userId} style={[styles.row, styles.wrap]}>
            <PersonLink userId={p.userId} name={p.name} onLeave={onClose} style={styles.who}>
            <Avatar url={p.avatarUrl} name={p.name} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="bodySemi" numberOfLines={1}>{p.userId === userId ? t('ppl.you') : (p.name ?? t('ppl.explorer'))}</AppText>
              <AppText variant="caption" color={colors.textMute}>{roleText(p.role)}</AppText>
            </View>
            </PersonLink>
            <FollowToggle quiet userId={p.userId} onLeave={onClose} />
            {p.userId === userId && p.role !== 'owner' ? (
              <Pressable onPress={() => ask(t('join.leaveQ'), t('join.leaveB'), t('ppl.leave'), () => remove.mutate(userId))} accessibilityRole="button" style={styles.action} hitSlop={6}>
                <AppText variant="label" color={colors.danger}>{t('ppl.leave')}</AppText>
              </Pressable>
            ) : isOwner && p.role !== 'owner' ? (
              <>
              <Pressable onPress={() => role.mutate([p.userId, p.role === 'editor' ? 'viewer' : 'editor'])} disabled={role.isPending} accessibilityRole="button" style={styles.action} hitSlop={6}>
                <AppText variant="meta" color={colors.accent}>{t(p.role === 'editor' ? 'join.noEdit' : 'join.letEdit')}</AppText>
              </Pressable>
              <Pressable onPress={() => ask(t('join.removeQ', { name: p.name ?? t('ppl.explorer') }), t('join.removeB'), t('ppl.remove'), () => remove.mutate(p.userId))} accessibilityRole="button" accessibilityLabel={t('ppl.removeA11y', { name: p.name ?? t('ppl.explorer') })} style={styles.action} hitSlop={6}>
                <AppText variant="meta" color={colors.textLo}>{t('ppl.remove')}</AppText>
              </Pressable>
              </>
            ) : null}
          </View>
        ))}
      </View>

      {canAdd && (followers.data ?? []).length ? (
        <View style={styles.addBox}>
          <AppText variant="bodySemi" accessibilityRole="header">{t('ppl.addTitle')}</AppText>
          <AppText variant="caption" color={colors.textLo} style={styles.note}>{t('ppl.addNote')}</AppText>
          {followers.isLoading ? <ActivityIndicator accessibilityLabel={t('ppl.loading')} color={colors.accent} /> : candidates.length === 0 ? (
            <AppText variant="meta" color={colors.textMute}>{t('ppl.allAdded')}</AppText>
          ) : candidates.map((f) => (
            <View key={f.id} style={styles.row}>
              <Avatar url={f.avatar_url} name={f.full_name} size={36} />
              <AppText variant="bodySemi" numberOfLines={1} style={{ flex: 1 }}>{f.full_name ?? t('ppl.explorer')}</AppText>
              <Pressable onPress={() => { setErr(null); add.mutate(f.id); }} disabled={add.isPending} accessibilityRole="button"
                accessibilityLabel={t('ppl.addA11y', { name: f.full_name ?? t('ppl.explorer') })} style={[styles.addBtn, add.isPending && { opacity: 0.6 }]}>
                <AppText variant="label" color={colors.onAccent}>{t('ppl.add')}</AppText>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {err ? <AppText variant="label" color={colors.danger} role="alert" style={styles.note}>{err}</AppText> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 48 },
  wrap: { flexWrap: 'wrap', rowGap: 0 },
  who: { flexGrow: 1, flexShrink: 1, flexBasis: 150, flexDirection: 'row', alignItems: 'center', gap: space.md },
  action: { minHeight: 36, justifyContent: 'center', paddingHorizontal: space.sm },
  addBox: { marginTop: space.lg, paddingTop: space.base, borderTopWidth: 1, borderColor: colors.line, gap: space.xs },
  note: { marginBottom: space.sm },
  addBtn: { backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: space.base, minHeight: 34, justifyContent: 'center' },
});
