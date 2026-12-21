import React from 'react';
import { Animated } from 'react-native';
import { colors } from '../../lib/theme';
import { usePop } from '../motion';
import { Icon } from './Icon';

// The save bookmark. It lands (a short settle) when it fills; un-saving is quiet, because
// taking something off a list isn't an event worth marking.
export function SaveMark({ saved, size = 19, onColor = colors.mark, offColor = colors.onPhoto }) {
  const scale = usePop(!!saved);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Icon name="bookmark" size={size} fill={!!saved} color={saved ? onColor : offColor} />
    </Animated.View>
  );
}
