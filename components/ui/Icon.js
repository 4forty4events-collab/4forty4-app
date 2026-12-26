import React from 'react';
import Svg, { Path, Circle, Rect, Line, G } from 'react-native-svg';
import { colors, strokeW, useMirrored } from '../../lib/theme';

// The Purday icon family. One set, drawn for this app, on the geometry of the logo:
//
//   * 24-unit grid, live area 3–21, a single 1.75 stroke.
//   * Square ends and mitred corners — the cut of the logo's ribbon. Curves are used
//     only where the thing itself is round (a clock face, a lens, a head).
//   * Boxes carry a 1-unit corner, matching radius.sm in the interface.
//   * The pin is the logo's pin: a drop with a square window, used wherever a place is
//     meant, so "place" reads the same on a map, a list and a route.
//   * Line by default. `fill` gives the solid state for marks that can be on/off
//     (bookmark, heart, star, pin, bell): the shape fills, its window stays open.
//
// Usage: <Icon name="search" size={20} color={colors.textLo} />
export function Icon({ name, size = 22, color = colors.textHi, strokeWidth = strokeW, fill = false, style }) {
  const mirrored = useMirrored();
  const S = { stroke: color, strokeWidth, strokeLinecap: 'square', strokeLinejoin: 'miter', strokeMiterlimit: 4, fill: 'none' };
  const R = { ...S, strokeLinecap: 'round', strokeLinejoin: 'round' }; // for strokes that end on a curve
  const F = fill ? color : 'none';
  const dot = (cx, cy, r = 1.1) => <Circle cx={cx} cy={cy} r={r} fill={color} stroke="none" />;
  const svg = (children) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>{children}</Svg>
  );

  // 'back' and 'forward' follow the reading direction; chevronLeft/Right never do.
  const glyph = name === 'back' ? (mirrored ? 'chevronRight' : 'chevronLeft')
    : name === 'forward' ? (mirrored ? 'chevronLeft' : 'chevronRight')
    : name;

  switch (glyph) {
    // ---- Movement -------------------------------------------------------------------
    case 'chevronLeft': return svg(<Path d="M14.5 5.5 L8 12 L14.5 18.5" {...S} />);
    case 'chevronRight': return svg(<Path d="M9.5 5.5 L16 12 L9.5 18.5" {...S} />);
    case 'chevronUp': return svg(<Path d="M5.5 14.5 L12 8 L18.5 14.5" {...S} />);
    case 'chevronDown': return svg(<Path d="M5.5 9.5 L12 16 L18.5 9.5" {...S} />);
    case 'close': return svg(<G><Line x1={6.5} y1={6.5} x2={17.5} y2={17.5} {...S} /><Line x1={17.5} y1={6.5} x2={6.5} y2={17.5} {...S} /></G>);
    case 'plus': return svg(<G><Line x1={12} y1={5} x2={12} y2={19} {...S} /><Line x1={5} y1={12} x2={19} y2={12} {...S} /></G>);
    case 'check': return svg(<Path d="M5 12.5 L9.8 17.3 L19 7" {...S} />);
    case 'more': return svg(<G><Rect x={4.6} y={11} width={2} height={2} fill={color} /><Rect x={11} y={11} width={2} height={2} fill={color} /><Rect x={17.4} y={11} width={2} height={2} fill={color} /></G>);
    case 'download': return svg(<G><Path d="M12 4 V14.5" {...S} /><Path d="M7.5 10 L12 14.5 L16.5 10" {...S} /><Path d="M5 19.5 H19" {...S} /></G>);

    // ---- Place and route: the pin family --------------------------------------------
    case 'pin': // the logo's pin: a drop with a square window
      return svg(<G>
        <Path d="M12 21 L6.6 14.2 A7 7 0 1 1 17.4 14.2 Z M9.6 7.3 H14.4 V12.1 H9.6 Z" fillRule="evenodd" {...S} fill={F} />
      </G>);
    case 'route': // the logo's ribbon laid flat: square stops ending in a pin
      return svg(<G>
        <Rect x={3.5} y={15.5} width={3} height={3} {...S} />
        <Path d="M6.5 17 H10.5 V11 H14" {...S} />
        <Path d="M17.5 13.5 L14.8 10 A3.6 3.6 0 1 1 20.2 10 Z" {...S} fill={F} />
      </G>);
    case 'map':
      return svg(<G>
        <Path d="M3.5 6.5 L9 4.5 L15 6.5 L20.5 4.5 V17.5 L15 19.5 L9 17.5 L3.5 19.5 Z" {...S} />
        <Line x1={9} y1={4.5} x2={9} y2={17.5} {...S} />
        <Line x1={15} y1={6.5} x2={15} y2={19.5} {...S} />
      </G>);
    case 'directions': // a turn arrow inside the square-cut sign
      return svg(<G>
        <Path d="M12 3.5 L20.5 12 L12 20.5 L3.5 12 Z" {...S} />
        <Path d="M9.8 14 V10.6 H14.2" {...S} />
        <Path d="M12.6 8.8 L14.4 10.6 L12.6 12.4" {...S} />
      </G>);
    case 'compass': // Right now: a needle pointing the way out
      return svg(<G>
        <Circle cx={12} cy={12} r={8.5} {...S} />
        <Path d="M15.6 8.4 L13.2 13.2 L8.4 15.6 L10.8 10.8 Z" {...S} fill={F} />
      </G>);
    case 'radar': // Radar: the two-ring scope, a sweep and a centre dot
      return svg(<G>
        <Circle cx={12} cy={12} r={8.5} {...S} />
        <Circle cx={12} cy={12} r={4.4} {...S} />
        <Line x1={12} y1={12} x2={18} y2={6} {...S} />
        <Circle cx={12} cy={12} r={1.3} fill={color} stroke="none" />
      </G>);
    case 'globe':
      return svg(<G>
        <Circle cx={12} cy={12} r={8.5} {...S} />
        <Path d="M3.5 12 H20.5" {...S} />
        <Path d="M12 3.5 C 8.6 7, 8.6 17, 12 20.5 C 15.4 17, 15.4 7, 12 3.5 Z" {...R} />
      </G>);

    case 'walk': // on foot: a stride
      return svg(<G>
        <Circle cx={13} cy={4.8} r={1.8} {...S} />
        <Path d="M10 20.5 L12 15 L14.5 17 V20.5" {...S} />
        <Path d="M12 15 L12.8 8.8 L9 10.8 V13.5" {...S} />
        <Path d="M12.8 8.8 L15 12 H17.5" {...S} />
      </G>);
    case 'bus':
      return svg(<G>
        <Rect x={5} y={3.5} width={14} height={14.5} rx={1} {...S} />
        <Path d="M5 11 H19" {...S} />
        <Path d="M7.5 18 V20.5 M16.5 18 V20.5" {...S} />
        <Rect x={7.5} y={13.5} width={2} height={2} fill={color} />
        <Rect x={14.5} y={13.5} width={2} height={2} fill={color} />
      </G>);
    case 'car':
      return svg(<G>
        <Path d="M3.5 17 V12.5 L6 7 H18 L20.5 12.5 V17 Z" {...S} />
        <Path d="M3.5 12.5 H20.5" {...S} />
        <Path d="M6 17 V19.5 M18 17 V19.5" {...S} />
        <Rect x={6.2} y={13.8} width={2} height={2} fill={color} />
        <Rect x={15.8} y={13.8} width={2} height={2} fill={color} />
      </G>);

    // ---- Time ---------------------------------------------------------------------------
    case 'calendar': // the date slab: a leaf with a bound top edge
      return svg(<G>
        <Rect x={4} y={5} width={16} height={15} rx={1} {...S} />
        <Path d="M4 9.5 H20" {...S} />
        <Path d="M8.5 3.5 V6.5 M15.5 3.5 V6.5" {...S} />
        <Rect x={11} y={13} width={2.4} height={2.4} fill={color} />
      </G>);
    case 'clock':
      return svg(<G>
        <Circle cx={12} cy={12} r={8} {...S} />
        <Path d="M12 7.5 V12 L15 14" {...S} />
      </G>);
    case 'ticket': // an event entry: a stub with a perforation
      return svg(<G>
        <Path d="M3.5 7 H20.5 V10 A2 2 0 0 0 20.5 14 V17 H3.5 V14 A2 2 0 0 0 3.5 10 Z" {...S} fill={F} />
        <Path d="M14.5 7.5 V9 M14.5 11.25 V12.75 M14.5 15 V16.5" {...S} stroke={fill ? colors.bgBase : color} />
      </G>);
    case 'live': // happening now: a square source with two arcs
      return svg(<G>
        <Rect x={10.5} y={10.5} width={3} height={3} fill={color} />
        <Path d="M8.2 8.2 A5.4 5.4 0 0 0 8.2 15.8 M15.8 8.2 A5.4 5.4 0 0 1 15.8 15.8" {...R} />
        <Path d="M5.4 5.4 A9.4 9.4 0 0 0 5.4 18.6 M18.6 5.4 A9.4 9.4 0 0 1 18.6 18.6" {...R} />
      </G>);

    // ---- Keep and react ---------------------------------------------------------------
    case 'bookmark':
      return svg(<Path d="M6 4 H18 V20.5 L12 16 L6 20.5 Z" {...S} fill={F} />);
    case 'heart':
      return svg(<Path d="M12 20 L4.6 12.6 A4.3 4.3 0 0 1 12 7 A4.3 4.3 0 0 1 19.4 12.6 Z" {...S} fill={F} />);
    case 'star':
      return svg(<Path d="M12 3.6 L14.6 9 L20.5 9.8 L16.2 13.9 L17.3 19.8 L12 16.9 L6.7 19.8 L7.8 13.9 L3.5 9.8 L9.4 9 Z" {...S} fill={F} />);
    case 'grid': // collections / browse
      return svg(<G>
        <Rect x={4} y={4} width={7} height={7} rx={1} {...S} fill={F} />
        <Rect x={13} y={4} width={7} height={7} rx={1} {...S} />
        <Rect x={4} y={13} width={7} height={7} rx={1} {...S} />
        <Rect x={13} y={13} width={7} height={7} rx={1} {...S} />
      </G>);
    case 'list':
      return svg(<G>
        <Rect x={4} y={5.5} width={2.4} height={2.4} fill={color} />
        <Rect x={4} y={10.8} width={2.4} height={2.4} fill={color} />
        <Rect x={4} y={16.1} width={2.4} height={2.4} fill={color} />
        <Path d="M9.5 6.7 H20 M9.5 12 H20 M9.5 17.3 H17" {...S} />
      </G>);

    // ---- People and talk ------------------------------------------------------------
    case 'user':
      return svg(<G>
        <Circle cx={12} cy={8.5} r={3.8} {...S} fill={F} />
        <Path d="M5 20 V18.5 A3.5 3.5 0 0 1 8.5 15 H15.5 A3.5 3.5 0 0 1 19 18.5 V20" {...S} />
      </G>);
    case 'people': // an outing's company
      return svg(<G>
        <Circle cx={9} cy={8.5} r={3.3} {...S} fill={F} />
        <Path d="M3.5 19.5 V18 A3 3 0 0 1 6.5 15 H11.5 A3 3 0 0 1 14.5 18 V19.5" {...S} />
        <Path d="M14.6 5.6 A3.3 3.3 0 0 1 14.6 11.4" {...R} />
        <Path d="M17 15 A3 3 0 0 1 20.5 18 V19.5" {...S} />
      </G>);
    case 'comment': // a speech box with a square-cut tail
      return svg(<Path d="M4 5 H20 V16.5 H11 L7 20 V16.5 H4 Z" {...S} fill={F} />);
    case 'play': return svg(<Path d="M7 4.5 L19 12 L7 19.5 Z" {...S} fill={F} />);
    case 'pause': return svg(<G><Rect x={6} y={5} width={4} height={14} {...S} fill={F} /><Rect x={14} y={5} width={4} height={14} {...S} fill={F} /></G>);
    case 'stop': return svg(<Rect x={6} y={6} width={12} height={12} rx={1} {...S} fill={F} />);
    case 'video': return svg(<G><Rect x={3} y={6.5} width={12} height={11} rx={1} {...S} fill={F} /><Path d="M15 11 L21 7.5 V16.5 L15 13" {...S} /></G>);
    case 'videoOff': return svg(<G><Path d="M8 6.5 H15 V13 M15 11 L21 7.5 V16.5 L17.5 14.4 M14 17.5 H3 V6.5 H4" {...S} /><Path d="M3.5 3.5 L20.5 20.5" {...S} /></G>);
    case 'micOff': return svg(<G><Path d="M9 9 V11.5 A3 3 0 0 0 13.6 14 M15 11 V6 A3 3 0 0 0 9.4 4.6" {...R} /><Path d="M6 11.5 A6 6 0 0 0 16 16 M12 17.8 V21" {...R} /><Path d="M3.5 3.5 L20.5 20.5" {...S} /></G>);
    case 'hangup': return svg(<Path d="M3.5 15.5 V12.5 C8 8 16 8 20.5 12.5 V15.5 L15.5 16 V12.8 C13.2 12 10.8 12 8.5 12.8 V16 Z" {...S} fill={F} />);
    case 'switchCamera': return svg(<G><Path d="M4 10 V7 H17 M14 4 L17 7 L14 10" {...S} /><Path d="M20 14 V17 H7 M10 14 L7 17 L10 20" {...S} /></G>);
    case 'speaker': return svg(<G><Path d="M4 9.5 H8 L13 5.5 V18.5 L8 14.5 H4 Z" {...S} fill={F} /><Path d="M16.5 9 A4.5 4.5 0 0 1 16.5 15" {...R} /></G>);
    case 'send':
      return svg(<G>
        <Path d="M3.8 11.8 L20.2 4.2 L13.6 20.4 L11 13.2 Z" {...S} fill={F} />
        <Line x1={11} y1={13.2} x2={20.2} y2={4.2} {...S} />
      </G>);
    case 'link': return svg(<G><Path d="M10 7.5 H6.5 A4.5 4.5 0 0 0 6.5 16.5 H10" {...S} /><Path d="M14 7.5 H17.5 A4.5 4.5 0 0 1 17.5 16.5 H14" {...S} /><Line x1={9} y1={12} x2={15} y2={12} {...S} /></G>);
    case 'share': // out of the box
      return svg(<G>
        <Path d="M8.5 9.5 H5.5 V20 H18.5 V9.5 H15.5" {...S} />
        <Path d="M12 3.8 V14" {...S} />
        <Path d="M8.5 7.3 L12 3.8 L15.5 7.3" {...S} />
      </G>);
    case 'bell':
      return svg(<G>
        <Path d="M5.5 17 H18.5 L17 14.5 V10 A5 5 0 0 0 7 10 V14.5 Z" {...S} fill={F} />
        <Path d="M10 20 H14" {...S} />
      </G>);
    case 'phone':
      return svg(<Path d="M7.4 3.8 H10 L11.4 7.8 L9.4 9.2 A11 11 0 0 0 14.8 14.6 L16.2 12.6 L20.2 14 V16.6 A2 2 0 0 1 18 18.6 A15 15 0 0 1 5.4 6 A2 2 0 0 1 7.4 3.8 Z" {...S} />);
    case 'mic':
      return svg(<G>
        <Rect x={9} y={3.5} width={6} height={10.5} rx={3} {...R} fill={F} />
        <Path d="M5.5 11 A6.5 6.5 0 0 0 18.5 11" {...R} />
        <Path d="M12 17.5 V20.5 M8.5 20.5 H15.5" {...S} />
      </G>);

    // ---- Make and change ----------------------------------------------------------
    case 'edit':
      return svg(<G>
        <Path d="M15.8 4.2 L19.8 8.2 L8.8 19.2 L4.2 19.8 L4.8 15.2 Z" {...S} fill={F} />
        <Line x1={13.4} y1={6.6} x2={17.4} y2={10.6} {...S} />
      </G>);
    case 'trash':
      return svg(<G>
        <Path d="M4.5 7 H19.5" {...S} />
        <Path d="M9.5 7 V4.5 H14.5 V7" {...S} />
        <Path d="M6.5 7 L7.4 20 H16.6 L17.5 7" {...S} />
        <Path d="M10.4 10.5 V16.5 M13.6 10.5 V16.5" {...S} />
      </G>);
    case 'camera':
      return svg(<G>
        <Path d="M3.5 8 H7.8 L9.4 5.5 H14.6 L16.2 8 H20.5 V19 H3.5 Z" {...S} />
        <Circle cx={12} cy={13.3} r={3.2} {...S} />
      </G>);
    case 'image':
      return svg(<G>
        <Rect x={3.5} y={4.5} width={17} height={15} rx={1} {...S} />
        <Rect x={7} y={8} width={3} height={3} {...S} />
        <Path d="M3.5 17 L9 12.5 L12.5 15.5 L16 12 L20.5 16" {...S} />
      </G>);
    case 'search':
      return svg(<G>
        <Circle cx={10.5} cy={10.5} r={6.3} {...S} />
        <Path d="M15.2 15.2 L20 20" {...S} />
      </G>);
    case 'settings': // two sliders with square knobs
      return svg(<G>
        <Path d="M3.5 8 H20.5 M3.5 16 H20.5" {...S} />
        <Rect x={7} y={5.5} width={5} height={5} {...S} fill={colors.bgBase} />
        <Rect x={12} y={13.5} width={5} height={5} {...S} fill={colors.bgBase} />
      </G>);
    case 'flag':
      return svg(<G>
        <Path d="M6 3.5 V20.5" {...S} />
        <Path d="M6 4.5 H17.5 L14.5 8.5 L17.5 12.5 H6" {...S} fill={F} />
      </G>);

    // ---- Purday features ----------------------------------------------------------
    case 'spark': // suggestions from Purday: a four-point star, cut not rounded
      return svg(<G>
        <Path d="M11 3.5 L12.8 9.2 L18.5 11 L12.8 12.8 L11 18.5 L9.2 12.8 L3.5 11 L9.2 9.2 Z" {...S} fill={F} />
        <Path d="M18 15.5 L18.8 17.2 L20.5 18 L18.8 18.8 L18 20.5 L17.2 18.8 L15.5 18 L17.2 17.2 Z" fill={color} />
      </G>);
    case 'gift': // an occasion: a box tied square
      return svg(<G>
        <Rect x={4} y={9} width={16} height={4} {...S} fill={F} />
        <Path d="M5.5 13 V20.5 H18.5 V13" {...S} />
        <Path d="M12 9 V20.5" {...S} stroke={fill ? colors.bgBase : color} />
        <Path d="M12 9 L8.6 5.6 A2 2 0 0 1 11.4 3.6 Z M12 9 L15.4 5.6 A2 2 0 0 0 12.6 3.6 Z" {...S} />
      </G>);
    case 'wallet': // Money: what the group spent
      return svg(<G>
        <Path d="M4 7 H18 V19 H4 Z" {...S} />
        <Path d="M4 7 L15 4 V7" {...S} />
        <Path d="M20.5 11 H14.5 V15 H20.5 Z" {...S} fill={F} />
      </G>);
    case 'bag':
      return svg(<G>
        <Path d="M5 8 H19 L18 20 H6 Z" {...S} />
        <Path d="M9 10.5 V7 A3 3 0 0 1 15 7 V10.5" {...R} />
      </G>);
    case 'shield': // Safety
      return svg(<G>
        <Path d="M12 3.5 L19 6.5 V11.5 C19 15.8 16 18.8 12 20.5 C8 18.8 5 15.8 5 11.5 V6.5 Z" {...S} />
        <Path d="M9 12 L11.2 14.2 L15.2 9.8" {...S} />
      </G>);
    case 'offline': // saved on this device
      return svg(<G>
        <Rect x={6} y={3.5} width={12} height={17} rx={1} {...S} />
        <Path d="M12 7.5 V14 M9.5 11.5 L12 14 L14.5 11.5" {...S} />
        <Path d="M10 17.5 H14" {...S} />
      </G>);
    case 'lock':
      return svg(<G>
        <Rect x={5} y={10.5} width={14} height={10} rx={1} {...S} fill={F} />
        <Path d="M8 10.5 V8 A4 4 0 0 1 16 8 V10.5" {...R} />
      </G>);
    case 'eye':
      return svg(<G>
        <Path d="M2.8 12 C 5.2 7.5, 8.4 5.5, 12 5.5 C 15.6 5.5, 18.8 7.5, 21.2 12 C 18.8 16.5, 15.6 18.5, 12 18.5 C 8.4 18.5, 5.2 16.5, 2.8 12 Z" {...R} />
        <Rect x={10} y={10} width={4} height={4} {...S} fill={F} />
      </G>);
    case 'sun':
      return svg(<G>
        <Rect x={8} y={8} width={8} height={8} {...S} fill={F} transform="rotate(45 12 12)" />
        <Path d="M12 2.8 V4.6 M12 19.4 V21.2 M2.8 12 H4.6 M19.4 12 H21.2" {...S} />
      </G>);
    case 'moon':
      return svg(<Path d="M19.5 14.6 A8 8 0 1 1 9.4 4.5 A6.4 6.4 0 0 0 19.5 14.6 Z" {...R} fill={F} />);
    case 'filter':
      return svg(<Path d="M4 5 H20 L14 12.5 V19.5 L10 17.5 V12.5 Z" {...S} fill={F} />);
    case 'info':
      return svg(<G>
        <Circle cx={12} cy={12} r={8.5} {...S} />
        <Path d="M12 11 V16.5" {...S} />
        <Rect x={11.1} y={7.2} width={1.8} height={1.8} fill={color} />
      </G>);
    case 'warning':
      return svg(<G>
        <Path d="M12 4 L20.5 19.5 H3.5 Z" {...S} />
        <Path d="M12 10 V14" {...S} />
        <Rect x={11.1} y={16} width={1.8} height={1.8} fill={color} />
      </G>);
    case 'help':
      return svg(<G>
        <Circle cx={12} cy={12} r={8.5} {...S} />
        <Path d="M9.6 9.6 A2.5 2.5 0 1 1 12 12.6 V13.8" {...R} />
        <Rect x={11.1} y={15.9} width={1.8} height={1.8} fill={color} />
      </G>);
    case 'logout':
      return svg(<G>
        <Path d="M13.5 4 H5 V20 H13.5" {...S} />
        <Path d="M10 12 H20 M16.5 8.5 L20 12 L16.5 15.5" {...S} />
      </G>);
    case 'code':
      return svg(<G><Path d="M9 7.5 L4.5 12 L9 16.5" {...S} /><Path d="M15 7.5 L19.5 12 L15 16.5" {...S} /></G>);

    default:
      if (__DEV__) console.warn(`Icon: unknown name "${name}"`);
      return svg(<Rect x={6} y={6} width={12} height={12} rx={1} {...S} />);
  }
}

// Every name the family draws, for the catalogue screen and tests.
export const ICON_NAMES = [
  'back', 'forward', 'chevronLeft', 'chevronRight', 'chevronUp', 'chevronDown', 'close', 'plus', 'check', 'more', 'download',
  'pin', 'route', 'map', 'directions', 'compass', 'radar', 'globe', 'walk', 'bus', 'car',
  'calendar', 'clock', 'ticket', 'live',
  'bookmark', 'heart', 'star', 'grid', 'list',
  'play', 'pause', 'stop', 'video', 'videoOff', 'micOff', 'hangup', 'switchCamera', 'speaker',
  'user', 'people', 'comment', 'send', 'share', 'bell', 'phone', 'mic',
  'edit', 'trash', 'camera', 'image', 'search', 'settings', 'flag',
  'spark', 'gift', 'wallet', 'bag', 'shield', 'offline', 'lock', 'eye', 'sun', 'moon', 'filter', 'info', 'warning', 'help', 'logout', 'code',
];
