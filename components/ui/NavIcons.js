import React from 'react';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { colors, isDark, strokeW } from '../../lib/theme';

// The five destinations, drawn in the same family as Icon.js (24 grid, 1.75 stroke,
// square ends, mitred corners). Each one is the idea of its tab, not a stock symbol:
//
//   Discover  the pin over a horizon line: places in the city
//   Feed      a moment: a photo frame with a caption line under it
//   Outings   the route: square stops ending in the pin
//   Saved     the bookmark, cut square
//   You       a person, with a square-cut shoulder line
//
// Active: the shape fills with the lime highlighter and its line turns forest, the same
// treatment a selected chip gets. Windows (the pin's square, the photo) stay open.
const SW = strokeW;

function tone(active) {
  return active
    ? { stroke: colors.accent, fill: colors.mark, fillOpacity: isDark ? 0.3 : 1 }
    : { stroke: colors.textLo, fill: 'none', fillOpacity: 0 };
}
const svgProps = (size) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none' });
const line = (t) => ({ stroke: t.stroke, strokeWidth: SW, strokeLinecap: 'square', strokeLinejoin: 'miter', strokeMiterlimit: 4 });
const filled = (t) => ({ ...line(t), fill: t.fill, fillOpacity: t.fillOpacity });

export function ExploreIcon({ active, size = 24 }) {
  const t = tone(active);
  return (
    <Svg {...svgProps(size)}>
      <Path d="M12 17 L7.4 11.2 A6 6 0 1 1 16.6 11.2 Z M10 5.6 H14 V9.6 H10 Z" fillRule="evenodd" {...filled(t)} />
      <Path d="M3.5 20.5 H20.5" {...line(t)} />
    </Svg>
  );
}

export function FeedIcon({ active, size = 24 }) {
  const t = tone(active);
  return (
    <Svg {...svgProps(size)}>
      <Rect x={4} y={3.5} width={16} height={12} rx={1} {...filled(t)} />
      <Path d="M4 13 L9 9 L12.5 11.8 L15.5 9.5 L20 13" {...line(t)} />
      <Path d="M4 20 H14" {...line(t)} />
    </Svg>
  );
}

export function TripsIcon({ active, size = 24 }) {
  const t = tone(active);
  return (
    <Svg {...svgProps(size)}>
      <Rect x={3.5} y={16} width={3.5} height={3.5} {...filled(t)} />
      <Path d="M7 17.75 H11 V11 H13.5" {...line(t)} />
      <Path d="M17.5 14 L14.4 10 A4 4 0 1 1 20.6 10 Z" {...filled(t)} />
    </Svg>
  );
}

export function SavedIcon({ active, size = 24 }) {
  const t = tone(active);
  return (
    <Svg {...svgProps(size)}>
      <Path d="M6 4 H18 V20.5 L12 16 L6 20.5 Z" {...filled(t)} />
    </Svg>
  );
}

export function ProfileIcon({ active, size = 24 }) {
  const t = tone(active);
  return (
    <Svg {...svgProps(size)}>
      <Circle cx={12} cy={8.5} r={3.9} {...filled(t)} />
      <Path d="M5 20.5 V18.5 A3.5 3.5 0 0 1 8.5 15 H15.5 A3.5 3.5 0 0 1 19 18.5 V20.5" {...line(t)} />
    </Svg>
  );
}

export const NAV_ICONS = {
  BrowseTab: ExploreIcon,
  FeedTab: FeedIcon,
  SavedTab: SavedIcon,
  TripsTab: TripsIcon,
  ProfileTab: ProfileIcon,
};
