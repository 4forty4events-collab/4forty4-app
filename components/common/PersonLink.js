import React from 'react';
import { Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useLocale } from '../../providers/LocaleProvider';

// A person's name or picture, wherever it appears, opens their profile. `onLeave` closes a
// sheet that would otherwise stay on top of the profile.
export function PersonLink({ userId, name, onLeave, style, children, hitSlop = 6 }) {
  const navigation = useNavigation();
  const { t } = useLocale();
  if (!userId) return React.Children.count(children) === 1 ? children : <>{children}</>;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={t('join.profileOf', { name: name || t('ppl.explorer') })} hitSlop={hitSlop} style={style}
      onPress={(e) => { e?.stopPropagation?.(); onLeave?.(); navigation.navigate('PublicProfile', { userId }); }}>
      {children}
    </Pressable>
  );
}
