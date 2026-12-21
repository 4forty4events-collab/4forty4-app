// First-visit welcome on Discover. Replaces the old country gate: a newcomer lands on
// the real app with three things they can do right now, no account needed. Shown only
// until the visitor picks anything or taps "Got it" (MarketProvider.needsOnboarding).
//
// Copy rule (design bible): nothing promised here that the app doesn't do. Every line
// describes a working flow a guest can open.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, useLayout } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';

const ACTIONS = [
  { key: 'radar', icon: 'radar', title: 'travel.nearTitle', body: 'travel.nearBody', route: 'Radar' },
  { key: 'plan', icon: 'spark', title: 'travel.dayTitle', body: 'travel.dayBody', route: 'Architect' },
  { key: 'tonight', icon: 'calendar', title: 'travel.tonightTitle', body: 'travel.tonightBody', route: 'DailyPulse' },
];

export function WelcomeIntro({ marketLabel, countryLabel, onAction, onChangeCountry, onDismiss }) {
  const { isDesktop } = useLayout();
  const { t } = useLocale();
  return (
    <View style={[styles.wrap, isDesktop && styles.wrapDesk]} accessibilityRole="region" aria-label={t('travel.welcomeRegion')}>
      <View style={isDesktop ? styles.deskIntro : null}>
        <AppText variant="display" style={isDesktop && styles.titleDesk}>
          {t('travel.welcomeTitle', { city: marketLabel })}
        </AppText>
        <AppText variant="body" color={colors.textLo} style={styles.lede}>
          {t('travel.welcomeLede')}
        </AppText>
      </View>

      <View style={[styles.actions, isDesktop && styles.actionsDesk]}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.key}
            accessibilityRole="button"
            accessibilityLabel={`${t(a.title)}. ${t(a.body)}`}
            onPress={() => onAction(a.route)}
            style={({ pressed, hovered }) => [styles.action, isDesktop && styles.actionDesk, (pressed || hovered) && styles.actionOn]}
          >
            <View style={styles.actionIcon}><Icon name={a.icon} size={20} color={colors.accent} /></View>
            <View style={styles.actionText}>
              <AppText variant="heading">{t(a.title)}</AppText>
              <AppText variant="label" color={colors.textLo}>{t(a.body)}</AppText>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.foot}>
        <Pressable accessibilityRole="button" onPress={onChangeCountry} hitSlop={8} style={styles.footBtn}>
          <AppText variant="label" color={colors.textLo}>{t('travel.exploring', { country: countryLabel ?? marketLabel })}</AppText>
          <AppText variant="label" color={colors.accent2}>{t('travel.changeCountry')}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onDismiss} hitSlop={8} style={styles.footBtn}>
          <AppText variant="bodySemi" color={colors.textHi}>{t('travel.gotIt')}</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: space.base, marginTop: space.sm, marginBottom: space.md,
    paddingTop: space.sm, paddingBottom: space.md, gap: space.md,
  },
  wrapDesk: { paddingTop: space.sm },
  deskIntro: { maxWidth: 720 },
  titleDesk: { fontSize: 44, lineHeight: 54, letterSpacing: -1.2 },
  lede: { maxWidth: 620 },
  actions: {},
  actionsDesk: { flexDirection: 'row', gap: space.xl },
  action: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line },
  actionDesk: { flex: 1 },
  actionOn: { borderTopColor: colors.accent },
  actionIcon: { paddingTop: 2 },
  actionText: { flex: 1, minWidth: 0, gap: 2 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  footBtn: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, minHeight: 44 },
});
