import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';
import { AppText, tint, colors } from '../../lib/theme';
import { Icon } from '../ui/Icon';

// Trust-tier badge — a verification signal, visually distinct from the Community
// achievement badges. Renders nothing for 'standard'/unknown. Dark-surface tints.
const TIER = {
  verified_citizen: { icon: 'shield', color: colors.info, bg: 'transparent', border: colors.info },
  community_guide: { icon: 'star', color: colors.star, bg: 'transparent', border: colors.star },
};

export function TrustBadge({ tier, compact = false }) {
  const { t } = useLocale();
  const cfg = TIER[tier];
  if (!cfg) return null;
  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
      <Icon name={cfg.icon} size={12} color={cfg.color} fill={cfg.icon === 'star'} />
      {!compact ? <AppText variant="caption" color={cfg.color}>{t(`safety.tier_${tier}`)}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 3, paddingVertical: 2, paddingHorizontal: 6 },
  icon: { fontSize: 11 },
});
