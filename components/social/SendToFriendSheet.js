import React, { useEffect, useState } from 'react';
import { View, Pressable, FlatList, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Spinner } from '../ui/Spinner';
import { Avatar } from './PostCard';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useQueryClient } from '@tanstack/react-query';
import { useConversations } from '../../lib/social/hooks';
import { useMyGroups } from '../../lib/social/groupHooks';
import { sendExtra } from '../../lib/chat/extras';
import { errorText } from '../../lib/i18n/errors';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';

// "Send to a friend" from a place or event page. Lists only the people the viewer already
// has a conversation with: a shared place is not a conversation opener, and the server
// refuses it as a cold message (enforce_explorer_chat), so offering strangers here would
// only produce refusals. With no conversations yet, the sheet says how to start one.
export function SendToFriendSheet({ visible, onClose, meId, listing }) {
  const { t } = useLocale();
  const { data: convos = [], isLoading } = useConversations(visible ? meId : null);
  const { data: groups = [] } = useMyGroups(visible ? meId : null);
  const qc = useQueryClient(); const [busyId, setBusyId] = useState(null);
  const [sentTo, setSentTo] = useState(null);
  const [error, setError] = useState(null);
  const title = listing?.title ?? listing?.name ?? '';

  // Reset when the sheet opens, not when it closes: clearing on close made the slide-out
  // animation flash the "no conversations yet" text after a successful send.
  useEffect(() => { if (visible) { setSentTo(null); setError(null); } }, [visible]);
  const close = () => { onClose?.(); };

  const send = (c) => {
    if (!listing?.id || busyId) return;
    setError(null); setBusyId(c.key);
    const what = listing.kind === 'outing' ? { trip: listing } : listing.kind === 'event' ? { eventId: listing.id } : { venueId: listing.id };
    sendExtra({ meId, to: c.group ? { groupId: c.id } : { peerId: c.id }, body: t('dm.shareBody', { title }), ...what }).then(() => {
      setSentTo(c.name || t('dm.chat')); setTimeout(close, 1400);
      [['dmThread'], ['conversations'], ['groupMessages'], ['myGroups']].forEach((queryKey) => qc.invalidateQueries({ queryKey }));
    }, (e) => setError(e?.code && listing.kind === 'outing' ? errorText(e, t) : t('dm.shareFail'))).finally(() => setBusyId(null));
  };

  const people = [...convos.map((c) => ({ key: c.otherId, id: c.otherId, name: c.name, avatarUrl: c.avatarUrl, at: c.lastAt })), ...groups.map((g) => ({ key: `g${g.id}`, id: g.id, name: g.name, group: true, at: g.lastAt }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return (
    <Sheet visible={visible} onClose={close} title={t('dm.pickPerson', { title })} avoidKeyboard={false}>
      {sentTo ? (
        <View style={styles.center} role="status" aria-live="polite">
          <AppText variant="bodySemi" color={colors.accent2}>{t('dm.sent', { name: sentTo })}</AppText>
        </View>
      ) : isLoading ? (
        <View style={styles.center}><Spinner color={colors.accent} /></View>
      ) : people.length === 0 ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('dm.noConvos')}</AppText>
        </View>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(c) => c.key}
          style={styles.list}
          renderItem={({ item: c }) => {
            const busy = busyId === c.key;
            return (
              <Pressable onPress={() => send(c)} disabled={!!busyId} accessibilityRole="button"
                accessibilityLabel={`${t('dm.send')}: ${c.name || t('dm.chat')}`}
                style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.rowOn]}>
                {c.group ? <View style={styles.groupIcon}><Icon name="people" size={20} color={colors.accent2} /></View> : <Avatar url={c.avatarUrl} name={c.name} size={40} />}
                <AppText variant="bodySemi" numberOfLines={1} style={styles.name}>{c.name || t('dm.chat')}</AppText>
                {busy ? <Spinner color={colors.accent} /> : null}
              </Pressable>
            );
          }}
        />
      )}
      {error ? <AppText variant="meta" color={colors.danger} style={styles.error} role="alert">{error}</AppText> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.xl, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.base },
  centerText: { textAlign: 'center', lineHeight: 21 },
  list: { maxHeight: 380 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.md },
  rowOn: { backgroundColor: colors.bgElevated },
  name: { flex: 1 },
  groupIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line },
  error: { textAlign: 'center', marginTop: space.sm },
});
