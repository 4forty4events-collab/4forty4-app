import React from 'react';
import { AppText, colors } from '../../lib/theme';
import { Icon, ICON_NAMES } from '../ui/Icon';

// The mark a collection was given. New collections pick from the icon family; ones made
// before keep the emoji their owner chose (it's their content, so it isn't rewritten).
export const COLLECTION_ICONS = ['pin', 'heart', 'star', 'ticket', 'route', 'camera', 'compass', 'people', 'gift', 'bag', 'globe', 'bookmark'];

export function CollectionGlyph({ value, size = 24, color = colors.accent }) {
  if (!value) return <Icon name="grid" size={size} color={color} />;
  if (ICON_NAMES.includes(value)) return <Icon name={value} size={size} color={color} />;
  return <AppText style={{ fontSize: size * 0.9, lineHeight: size * 1.2 }}>{value}</AppText>;
}
