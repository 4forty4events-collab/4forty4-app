import React, { useState } from 'react';
import { Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { FollowButton } from './FollowButton';
import { useSession } from '../../providers/SessionProvider';
import { useLocale } from '../../providers/LocaleProvider';
import { useFollowingIds, useToggleFollow } from '../../lib/social/hooks';
import { errorText } from '../../lib/i18n/errors';

// Follow someone from wherever you meet them. With `quiet`, people you already follow show
// nothing; someone you follow just now shows "Following" so the press is confirmed.
export function FollowToggle({ userId, quiet = false, onLeave, style }) {
  const { session } = useSession();
  const { t } = useLocale();
  const navigation = useNavigation();
  const me = session?.user?.id ?? null;
  const { data: ids, isSuccess } = useFollowingIds(me);
  const toggle = useToggleFollow(me);
  const [pressed, setPressed] = useState(false);
  if (!userId || userId === me || (me && !isSuccess)) return null;
  const following = !!ids?.has(userId);
  if (quiet && following && !pressed) return null;
  return (
    <FollowButton isFollowing={following} style={[{ minWidth: 84, minHeight: 36, paddingVertical: 6 }, style]}
      onPress={() => {
        if (!me) { onLeave?.(); navigation.navigate('SignIn'); return; }
        setPressed(true);
        toggle.mutate({ targetId: userId, follow: !following }, { onError: (e) => Alert.alert(t('join.followErr'), errorText(e, t)) });
      }} />
  );
}
