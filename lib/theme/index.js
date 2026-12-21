// Barrel for the design system. Import tokens + primitives from one place:
//   import { colors, space, radius, type, AppText, useReducedMotion } from '../lib/theme';
export * from './tokens';
export { isDark, themeChoice, setThemeChoice } from './scheme';
export { AppText } from './AppText';
export { useReducedMotion } from './useReducedMotion';
export { useLayout, layoutFor, columnsFor, railWidthFor, BREAKPOINTS, RAIL, READING_MAX, CONTENT_MAX, FrameWidthContext } from './layout';

import { Platform } from 'react-native';
// Text aligned to the far side of a row: follows the reading direction on web. React
// Native has no 'end' value, and native layouts aren't mirrored yet, so 'right' there.
export const TEXT_END = Platform.OS === 'web' ? 'end' : 'right';
export { useMirrored } from './useMirrored';
