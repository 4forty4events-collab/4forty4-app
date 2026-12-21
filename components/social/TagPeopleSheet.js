import React from 'react';
import { View, FlatList, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { Avatar } from './PostCard';
import { useTaggablePeople, useTagPerson, useCancelTag } from '../../lib/social/tagHooks';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { AppText, colors, space, radius } from '../../lib/theme';

// The author's side of tagging.
//
// The candidate list is the EXPERIENCE'S ROSTER, not a user search. That is the whole
// design: tagging is an association between people who were actually there, so it never
// becomes a way to look strangers up. A post with no outing attached has no roster and
// therefore nothing to offer, which the empty state says plainly.
//
// Nothing here creates a public association. Every row starts as an offer the other
// person has to accept, and the UI never shows a pending tag as though it were settled.

const STATUS = {
  pending:  { tone: 'muted', cancellable: true },
  accepted: { tone: 'good' },
  declined: { tone: 'muted' },
};

function roleLabel(role, t) {
  if (role === 'owner') return t('feed.host');
  if (role === 'editor') return t('feed.cohost');
  return null;
}

export function TagPeopleSheet({ visible, onClose, postId }) {
  const { t } = useLocale();
  const { data: people = [], isLoading, isError } = useTaggablePeople(postId, visible);
  const tag = useTagPerson(postId);
  const cancel = useCancelTag(postId);

  const fail = (e) => Alert.alert(t('err.title'), errorText(e, t));

  const renderItem = ({ item }) => {
    const st = item.tagStatus ? STATUS[item.tagStatus] : null;
    const busy = (tag.isPending && tag.variables?.userId === item.id)
              || (cancel.isPending && cancel.variables?.userId === item.id);

    return (
      <View style={styles.row}>
        <Avatar url={item.avatarUrl} name={item.name} size={40} />
        <View style={styles.rowBody}>
          <AppText variant="bodySemi" numberOfLines={1}>{item.name ?? t('feed.explorer')}</AppText>
          {roleLabel(item.role, t) ? (
            <AppText variant="caption" color={colors.textMute}>{roleLabel(item.role, t)}</AppText>
          ) : null}
        </View>

        {busy ? <ActivityIndicator accessibilityLabel={t('err.loading')} size="small" color={colors.textLo} />
          : st ? (
            st.cancellable ? (
              <TouchableOpacity
                onPress={() => cancel.mutate({ userId: item.id }, { onError: fail })}
                accessibilityRole="button"
                accessibilityLabel={t('feed.tCancelA11y', { n: item.name ?? t('feed.thisPerson') })}
              >
                <AppText variant="label" color={colors.textLo}>{t(`feed.t_${item.tagStatus}`)} · {t('feed.cancel')}</AppText>
              </TouchableOpacity>
            ) : (
              <AppText variant="label" color={st.tone === 'good' ? colors.success : colors.textMute}>
                {t(`feed.t_${item.tagStatus}`)}
              </AppText>
            )
          ) : (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => tag.mutate({ userId: item.id }, { onError: fail })}
              accessibilityRole="button"
              accessibilityLabel={t('feed.tA11y', { n: item.name ?? t('feed.thisPerson') })}
            >
              <Icon name="plus" size={14} color={colors.onAccent} />
              <AppText variant="label" color={colors.onAccent}>{t('feed.tGo')}</AppText>
            </TouchableOpacity>
          )}
      </View>
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t('feed.tag')}>
      <AppText variant="label" color={colors.textLo} style={styles.hint}>
        {t('feed.tHint')}
      </AppText>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel={t('err.loading')} color={colors.accent} /></View>
      ) : isError ? (
        <AppText variant="body" color={colors.danger} style={styles.center}>
          {t('feed.tErr')}
        </AppText>
      ) : people.length === 0 ? (
        // Two different causes, one honest sentence: the post has no outing attached, or
        // its roster is just you. Both mean there is nobody legitimate to offer.
        <AppText variant="body" color={colors.textLo} style={styles.center}>
          {t('feed.tNone')}
        </AppText>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          style={styles.list}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  hint: { marginBottom: space.base, lineHeight: 18 },
  center: { paddingVertical: space.xl, textAlign: 'center' },
  list: { maxHeight: 360 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowBody: { flex: 1, gap: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12 },
});
