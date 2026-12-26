import React from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Icon } from '../ui/Icon';
import { UnreadBadge } from '../ui/UnreadBadge';
import { TAP, colors, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { useAllUnread } from '../../lib/social/groupHooks';

// Messages, one tap away from every tab on a phone, with what's waiting. The desktop rail has its own.
export function MessagesButton({ userId }) {
  const { isDesktop } = useLayout(); const { t } = useLocale(); const navigation = useNavigation(); const n = useAllUnread(isDesktop ? null : userId);
  if (isDesktop || !userId) return null;
  return (
    <Pressable onPress={() => navigation.navigate('Conversations')} accessibilityRole="button" style={[TAP, { alignItems: 'center', justifyContent: 'center' }]}
      accessibilityLabel={n > 0 ? `${t('feed.messages')}, ${t('nav.unread', { n })}` : t('feed.messages')}>
      <Icon name="comment" size={21} color={colors.textHi} /><UnreadBadge count={n} />
    </Pressable>
  );
}
