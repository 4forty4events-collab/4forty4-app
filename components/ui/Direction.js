import React from 'react';
import { View, Platform } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';

// Right-to-left on web comes from the document (LocaleProvider sets `dir`), so rows,
// text and start/end styles mirror by themselves. Two things can't:
//
//   LtrBox   : content whose maths assumes left-to-right (paged photos, maps, marquees).
//              Scroll offsets are negative in an RTL scroller and break paging.
//   shelfRtl : a snapping FlatList. Inside an LtrBox it is `inverted` for Arabic, so the
//              first card sits on the right and swiping goes the right way, while offsets
//              stay positive. Each card is wrapped in <RtlCell> to read RTL again.
//
// On native these are plain Views: the app does not force an RTL layout there yet.
const WEB = Platform.OS === 'web';

export function LtrBox({ children, style }) {
  return <View style={style} {...(WEB ? { dir: 'ltr' } : null)}>{children}</View>;
}

export function RtlCell({ children, style }) {
  const { isRTL } = useLocale();
  return <View style={style} {...(WEB ? { dir: isRTL ? 'rtl' : 'ltr' } : null)}>{children}</View>;
}

export function useShelfRtl() {
  const { isRTL } = useLocale();
  return WEB && isRTL;
}
