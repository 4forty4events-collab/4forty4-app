import React from 'react';
import { Text } from 'react-native';
import { type as typeScale, colors, ARABIC_RE, fontForVariant } from './tokens';
import { useMirrored } from './useMirrored';

// The one text primitive. Pick a `variant` from the type scale; Arabic text is
// routed to IBM Plex Sans Arabic at a matching weight. Defaults to the main text colour.
//
// In a mirrored (Arabic, web) layout, Latin names still line up with the right edge, and
// arrows point the way the reader is going. The other way round, an Arabic name in a French or
// English list keeps to the list's own edge; Arabic paragraphs still start on the right.
const ARROWS = { '→': '←', '←': '→' };
const LINES = new Set(['display', 'title', 'heading', 'bodySemi', 'bodyMed', 'label', 'meta', 'caption']);
const CHEVRONS = { '‹': '›', '›': '‹' };

function mirrorArrows(node) {
  if (typeof node === 'string') return CHEVRONS[node] ?? node.replace(/[→←]/g, (c) => ARROWS[c]);
  // A chevron next to Arabic text is already flipped by the browser's bidi rules.
  if (Array.isArray(node)) return node.map((c) => (typeof c === 'string' ? c.replace(/[→←]/g, (a) => ARROWS[a]) : c));
  return node;
}

export function AppText({ variant = 'body', color, style, children, ...rest }) {
  const mirrored = useMirrored();
  const base = typeScale[variant] ?? typeScale.body;
  const flat = typeof children === 'string' ? children : Array.isArray(children) ? children.filter((c) => typeof c === 'string').join('') : '';
  const isArabic = ARABIC_RE.test(flat);
  return (
    <Text
      {...rest}
      style={[base, { fontFamily: fontForVariant(variant, isArabic), color: color ?? colors.textHi }, mirrored ? { textAlign: 'right' } : isArabic && LINES.has(variant) ? { textAlign: 'left' } : null, style]}
    >
      {mirrored ? mirrorArrows(children) : children}
    </Text>
  );
}
