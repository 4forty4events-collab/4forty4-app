import React from 'react';
import { TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText, colors, radius, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// Presentational follow toggle. Filled accent = "Follow", quiet outline =
// "Following" (so unfollowing reads as the reversible action). Parent owns state.
export function FollowButton({ isFollowing, loading, onPress, style }) {
  const { t: tr } = useLocale();
  return (
    <TouchableOpacity
      style={[styles.btn, isFollowing ? styles.following : styles.follow, style]}
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      aria-pressed={!!isFollowing}
    >
      {loading ? (
        <ActivityIndicator accessibilityLabel="Loading" size="small" color={isFollowing ? colors.textHi : colors.onAccent} />
      ) : (
        <AppText variant="label" color={isFollowing ? colors.textHi : colors.onAccent}>
          {isFollowing ? tr('ui.following') : tr('ui.follow')}
        </AppText>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: { minWidth: 104, paddingVertical: 9, paddingHorizontal: space.base, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  follow: { backgroundColor: colors.accent, borderColor: colors.accent },
  following: { backgroundColor: 'transparent', borderColor: colors.line },
});
