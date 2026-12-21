import React, { useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius, fonts, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { TIPS, formatAmount } from './catalog';

// Interactive "Direct Contribution" tier — a lighter card variant for supporters who
// just want to fund the platform without merch. Pick a preset (market currency), or
// leave it and Contribute uses the middle tier. onContribute(amountLabel) opens the
// same manual-payment checkout the apparel uses.
export function TipJarCard({ market, onContribute }) {
  const { t } = useLocale();
  const tiers = TIPS[market] ?? TIPS.DZ;
  const [selected, setSelected] = useState(tiers[1]);

  return (
    <View style={styles.halo}>
      <View style={styles.card}>
        <View style={styles.headRow}>
          <View style={styles.iconBadge}><Icon name="heart" size={18} color={colors.accent} fill /></View>
          <View style={{ flex: 1 }}>
            <AppText variant="heading" style={styles.title}>{t('shop.tip')}</AppText>
          </View>
        </View>

        <AppText variant="body" color={colors.textLo} style={styles.blurb}>
          {t('shop.tipB')}
        </AppText>

        <View style={styles.tierRow}>
          {tiers.map((amount) => {
            const on = selected === amount;
            return (
              <Pressable
                key={amount}
                onPress={() => setSelected(amount)}
                style={[styles.tier, on && styles.tierOn]}
                accessibilityRole="button"
                aria-pressed={on}
              >
                <AppText style={[styles.tierText, on && styles.tierTextOn]}>{formatAmount(amount, market)}</AppText>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => onContribute(formatAmount(selected, market))}
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          accessibilityRole="button"
        >
          <AppText variant="label" color={colors.onAccent}>{t('shop.give', { amount: formatAmount(selected, market) })}</AppText>
          <Icon name="send" size={16} color={colors.onAccent} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: { marginBottom: space.xl },
  card: { borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, padding: space.lg, backgroundColor: colors.bgElevated },

  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconBadge: { width: 42, height: 42, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(colors.accent, 0.16), borderWidth: 1, borderColor: tint(colors.accent, 0.4) },
  kicker: {},
  title: { marginTop: 2 },
  blurb: { marginTop: space.md, lineHeight: 21 },

  tierRow: { flexDirection: 'row', gap: space.sm, marginTop: space.lg },
  tier: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  tierOn: { borderColor: colors.accent, backgroundColor: tint(colors.accent, 0.14) },
  tierText: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.textLo },
  tierTextOn: { color: colors.textHi },

  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, marginTop: space.lg, backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 15 },
  ctaPressed: { backgroundColor: colors.accentPress },
});
