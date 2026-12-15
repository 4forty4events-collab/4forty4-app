// One source of truth for screen-size decisions.
//
// Purday has two deliberate compositions, not one stretched layout:
//   - compact (phones, small tablets): one column, thumb-reach floating tab pod,
//     bottom sheets, full-bleed imagery.
//   - desktop (>= 1024 px wide: laptops, monitors, iPad landscape): a persistent
//     navigation rail on the left, content laid out in panes and grids that use the
//     width (master/detail, context panels), pointer + keyboard affordances.
// Widths from here already subtract the rail, so a screen never sizes itself against
// space it doesn't have.
import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

export const BREAKPOINTS = { tablet: 768, desktop: 1024, wide: 1280, ultra: 1600 };
export const RAIL = { full: 236, compact: 76 };
// Readable measure for text-first pages (settings, notifications, forms).
export const READING_MAX = 760;
// Widest a content grid grows before margins take over (ultra-wide monitors).
export const CONTENT_MAX = 1360;

export function railWidthFor(width) {
  if (width < BREAKPOINTS.desktop) return 0;
  return width >= BREAKPOINTS.wide ? RAIL.full : RAIL.compact;
}

export function layoutFor(width, height = 800) {
  const railW = railWidthFor(width);
  const isDesktop = railW > 0;
  const contentW = width - railW;
  return {
    width,
    height,
    railW,
    contentW,
    isDesktop,
    isWide: width >= BREAKPOINTS.wide,
    isTablet: width >= BREAKPOINTS.tablet && !isDesktop,
    // Horizontal page gutter: 16 on phones (bible), roomier on big screens.
    gutter: isDesktop ? (contentW >= 1200 ? 40 : 28) : 16,
  };
}

// How many columns of at least `minCol` px fit in `available`, with `gap` between.
export function columnsFor(available, minCol, gap = 16, max = 6) {
  return Math.max(1, Math.min(max, Math.floor((available + gap) / (minCol + gap))));
}

// A desktop frame (DesktopFrame) narrows the usable width for the screen inside it;
// components read that through useLayout so they size to the column, not the window.
export const FrameWidthContext = createContext(null);

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const frameW = useContext(FrameWidthContext);
  const l = layoutFor(width, height);
  if (frameW && frameW < l.contentW) {
    return { ...l, contentW: frameW, gutter: l.isDesktop ? 28 : l.gutter, framed: true };
  }
  return l;
}
