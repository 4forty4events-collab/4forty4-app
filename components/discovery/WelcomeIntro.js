// First-visit welcome on Discover. Replaces the old country gate: a newcomer lands on
// the real app with three things they can do right now, no account needed. Shown only
// until the visitor picks anything or taps "Got it" (MarketProvider.needsOnboarding).
//
// Copy rule (design bible): nothing promised here that the app doesn't do. Every line
// describes a working flow a guest can open.
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, radius, space, useLayout } from '../../lib/theme';
import { Icon } from '../ui/Icon';

const ACTIONS = [
  { key: 'radar', icon: 'radar', title: "What's open near me", body: 'Places and events around you, with distance and hours.', route: 'Radar' },
  { key: 'plan', icon: 'spark', title: 'Build a day out', body: 'Pick a mood and a budget; get a route of real places.', route: 'Architect' },
  { key: 'tonight', icon: 'calendar', title: 'Tonight', body: 'Events coming up, soonest first.', route: 'DailyPulse' },
];

export function WelcomeIntro({ marketLabel, countryLabel, onAction, onChangeCountry, onDismiss }) {
  const { isDesktop } = useLayout();
  return (
    <View style={[styles.wrap, isDesktop && styles.wrapDesk]} accessibilityRole="region" aria-label="Welcome to Purday">
      <View style={isDesktop ? styles.deskIntro : null}>
        <AppText variant="display" style={[styles.title, isDesktop && styles.titleDesk]}>
          {`See what's worth doing in ${marketLabel} today`}
        </AppText>
        <AppText variant="body" color={colors.textLo} style={styles.lede}>
          Real places with photos and opening hours. Look around freely; sign in only when you want to plan with friends.
        </AppText>
      </View>

      <View style={[styles.actions, isDesktop && styles.actionsDesk]}>
        {ACTIONS.map((a) => (
          <Pressable
            key={a.key}
            accessibilityRole="button"
            accessibilityLabel={`${a.title}. ${a.body}`}
            onPress={() => onAction(a.route)}
            style={({ pressed, hovered }) => [styles.action, isDesktop && styles.actionDesk, (pressed || hovered) && styles.actionOn]}
          >
            <View style={styles.actionIcon}><Icon name={a.icon} size={20} color={colors.accent} /></View>
            <View style={styles.actionText}>
              <AppText variant="bodySemi">{a.title}</AppText>
              <AppText variant="label" color={colors.textLo}>{a.body}</AppText>
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.foot}>
        <Pressable accessibilityRole="button" onPress={onChangeCountry} hitSlop={8} style={styles.footBtn}>
          <AppText variant="label" color={colors.textLo}>{`Exploring ${countryLabel ?? marketLabel}. `}</AppText>
          <AppText variant="label" color={colors.accent2}>Change country</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onDismiss} hitSlop={8} style={styles.footBtn}>
          <AppText variant="bodySemi" color={colors.textHi}>Got it</AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: space.base, marginTop: space.sm, marginBottom: space.md,
    paddingTop: space.lg, paddingBottom: space.md, gap: space.md,
    borderTopWidth: 2, borderTopColor: colors.accent,
  },
  wrapDesk: { marginHorizontal: 0, paddingTop: space.xl },
  deskIntro: { maxWidth: 720 },
  title: { fontSize: 30, lineHeight: 36 },
  titleDesk: { fontSize: 40, lineHeight: 46 },
  lede: { maxWidth: 620 },
  actions: { gap: space.sm },
  actionsDesk: { flexDirection: 'row' },
  action: {
    flexDirection: 'row', alignItems: 'flex-start', gap: space.md,
    paddingVertical: space.md, paddingHorizontal: space.md,
    backgroundColor: colors.bgElevated, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.line,
  },
  actionDesk: { flex: 1 },
  actionOn: { borderColor: colors.accent },
  actionIcon: { paddingTop: 2 },
  actionText: { flex: 1, minWidth: 0, gap: 2 },
  foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  footBtn: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
});
