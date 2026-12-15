import React from 'react';
import { View, FlatList, TouchableOpacity, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { Avatar } from './PostCard';
import { useTaggablePeople, useTagPerson, useCancelTag } from '../../lib/social/tagHooks';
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

const STATUS_COPY = {
  pending:  { label: 'Waiting for them', tone: 'muted', action: 'Cancel' },
  accepted: { label: 'Tagged', tone: 'good', action: null },
  declined: { label: 'Declined', tone: 'muted', action: null },
};

function roleLabel(role) {
  if (role === 'owner') return 'Host';
  if (role === 'editor') return 'Co-host';
  return null;
}

export function TagPeopleSheet({ visible, onClose, postId }) {
  const { data: people = [], isLoading, isError } = useTaggablePeople(postId, visible);
  const tag = useTagPerson(postId);
  const cancel = useCancelTag(postId);

  const fail = (e) => Alert.alert('Could not do that', String(e?.message ?? e));

  const renderItem = ({ item }) => {
    const st = item.tagStatus ? STATUS_COPY[item.tagStatus] : null;
    const busy = (tag.isPending && tag.variables?.userId === item.id)
              || (cancel.isPending && cancel.variables?.userId === item.id);

    return (
      <View style={styles.row}>
        <Avatar url={item.avatarUrl} name={item.name} size={40} />
        <View style={styles.rowBody}>
          <AppText variant="bodySemi" numberOfLines={1}>{item.name ?? 'Explorer'}</AppText>
          {roleLabel(item.role) ? (
            <AppText variant="caption" color={colors.textMute}>{roleLabel(item.role)}</AppText>
          ) : null}
        </View>

        {busy ? <ActivityIndicator accessibilityLabel="Loading" size="small" color={colors.textLo} />
          : st ? (
            st.action ? (
              <TouchableOpacity
                onPress={() => cancel.mutate({ userId: item.id }, { onError: fail })}
                accessibilityRole="button"
                accessibilityLabel={`${st.action} tag for ${item.name ?? 'this person'}`}
              >
                <AppText variant="label" color={colors.textLo}>{st.label} · {st.action}</AppText>
              </TouchableOpacity>
            ) : (
              <AppText variant="label" color={st.tone === 'good' ? colors.success : colors.textMute}>
                {st.label}
              </AppText>
            )
          ) : (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => tag.mutate({ userId: item.id }, { onError: fail })}
              accessibilityRole="button"
              accessibilityLabel={`Tag ${item.name ?? 'this person'}`}
            >
              <Icon name="plus" size={14} color={colors.onAccent} />
              <AppText variant="label" color={colors.onAccent}>Tag</AppText>
            </TouchableOpacity>
          )}
      </View>
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Tag people">
      <AppText variant="label" color={colors.textLo} style={styles.hint}>
        People you tag are asked first. They only appear on this post if they accept.
      </AppText>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" color={colors.accent} /></View>
      ) : isError ? (
        <AppText variant="body" color={colors.danger} style={styles.center}>
          Couldn’t load the people on this outing.
        </AppText>
      ) : people.length === 0 ? (
        // Two different causes, one honest sentence: the post has no outing attached, or
        // its roster is just you. Both mean there is nobody legitimate to offer.
        <AppText variant="body" color={colors.textLo} style={styles.center}>
          Nobody to tag yet. You can tag people who were on the outing this post came from.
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
