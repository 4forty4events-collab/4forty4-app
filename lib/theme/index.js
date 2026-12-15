// Barrel for the design system. Import tokens + primitives from one place:
//   import { colors, space, radius, type, AppText, useReducedMotion } from '../lib/theme';
export * from './tokens';
export { AppText } from './AppText';
export { useReducedMotion } from './useReducedMotion';
export { useLayout, layoutFor, columnsFor, railWidthFor, BREAKPOINTS, RAIL, READING_MAX, CONTENT_MAX, FrameWidthContext } from './layout';
