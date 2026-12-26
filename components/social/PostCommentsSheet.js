import React, { useState } from 'react';
import { Modal, View, TextInput, FlatList, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareView } from '../ui/KeyboardAwareView';
import { usePostComments, useAddComment, useDeleteComment } from '../../lib/social/hooks';
import { Avatar, timeAgo } from './PostCard';
import { Icon } from '../ui/Icon';
import { PersonLink } from '../common/PersonLink';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { AppText, colors, space, radius, fonts, tint } from '../../lib/theme';

// Comments for a moment — a bottom sheet with the thread + a composer. Reads/writes the
// post_comments table (comment_count is trigger-maintained). Own comments are deletable.
export function PostCommentsSheet({ visible, onClose, post, userId, onRequireAuth }) {
  const { t, isRTL } = useLocale();
  const postId = visible ? post?.id : null;
  const { data: comments = [], isLoading } = usePostComments(postId);
  const add = useAddComment(post?.id);
  const del = useDeleteComment(post?.id);
  const [text, setText] = useState('');
  const insets = useSafeAreaInsets();

  const submit = () => {
    if (!userId) { onRequireAuth?.(); return; }
    const body = text.trim();
    if (!body) return;
    add.mutate({ userId, body }, {
      onSuccess: () => setText(''),
      onError: (e) => Alert.alert(t('feed.cErr'), errorText(e, t)),
    });
  };

  const confirmDelete = (c) => Alert.alert(t('feed.cDelQ'), null, [
    { text: t('feed.del'), style: 'destructive', onPress: () => del.mutate(c.id) },
    { text: t('feed.cancel'), style: 'cancel' },
  ]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAwareView style={styles.fill}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: space.base + insets.bottom }]}>
          <View style={styles.handle} />
          <AppText variant="title" style={styles.title}>{t('feed.comments')}</AppText>

          <FlatList
            data={comments}
            keyExtractor={(c) => c.id}
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              isLoading
                ? <View style={styles.empty}><ActivityIndicator accessibilityLabel={t('err.loading')} color={colors.accent} /></View>
                : <View style={styles.empty}><AppText variant="body" color={colors.textLo}>{t('feed.cNone')}</AppText></View>
            }
            renderItem={({ item: c }) => (
              <View style={styles.row}>
                <PersonLink userId={c.userId} name={c.author?.name} onLeave={onClose}><Avatar url={c.author?.avatarUrl} name={c.author?.name} size={34} /></PersonLink>
                <View style={styles.rowBody}>
                  <PersonLink userId={c.userId} name={c.author?.name} onLeave={onClose} style={styles.name}><AppText variant="bodySemi">{c.author?.name || t('feed.someone')}</AppText></PersonLink>
                  <AppText variant="body">{c.body}</AppText>
                  <AppText variant="caption" color={colors.textMute}>{timeAgo(c.createdAt, t)}</AppText>
                </View>
                {c.userId === userId ? (
                  <Pressable onPress={() => confirmDelete(c)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('feed.cDel')}><Icon name="trash" size={15} color={colors.textMute} /></Pressable>
                ) : null}
              </View>
            )}
          />

          <View style={styles.composer}>
            <TextInput
              style={[styles.input, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]}
              value={text}
              onChangeText={setText}
              placeholder={userId ? t('feed.cAdd') : t('feed.cSign')}
              accessibilityLabel={userId ? t('feed.cAdd') : t('feed.cSign')}
              placeholderTextColor={colors.textMute}
              editable={!!userId}
              onFocus={() => { if (!userId) onRequireAuth?.(); }}
              maxLength={500}
              multiline
            />
            <Pressable style={[styles.send, (!text.trim() || add.isPending) && styles.sendOff]} onPress={submit} disabled={!text.trim() || add.isPending} accessibilityRole="button" accessibilityLabel={t('feed.cSend')}>
              {add.isPending ? <ActivityIndicator accessibilityLabel={t('err.loading')} size="small" color={colors.onAccent} /> : <Icon name="send" size={18} color={colors.onAccent} />}
            </Pressable>
          </View>
        </View>
      </KeyboardAwareView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, paddingTop: space.md, paddingBottom: space.base, maxHeight: '82%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.sm },
  title: { paddingHorizontal: space.base, marginBottom: space.sm },
  list: { paddingHorizontal: space.base },
  empty: { paddingVertical: space.xl, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: space.sm },
  name: { alignSelf: 'flex-start' },
  rowBody: { flex: 1, gap: 2 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingHorizontal: space.base, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { flex: 1, maxHeight: 110, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.5 },
});
