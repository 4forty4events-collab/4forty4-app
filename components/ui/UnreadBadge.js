import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { AppText, colors } from '../../lib/theme';
import { usePop } from '../motion';

// The unread count on the bell. It lands when the number goes UP (something new arrived)
// and changes silently when it goes down (you read things). Hidden at zero.
export function UnreadBadge({ count, style }) {
  const prev = useRef(count);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (count > (prev.current ?? 0)) setBump((b) => b + 1);
    prev.current = count;
  }, [count]);
  const scale = usePop(bump);
  if (!count) return null;
  return (
    <Animated.View style={[styles.badge, style, { transform: [{ scale }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="caption" color={colors.onLive}>{count > 99 ? '99+' : count}</AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: 2, end: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center' },
});
