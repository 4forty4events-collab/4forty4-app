import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet } from 'react-native';
import { useBreath } from '../motion';
import { AppText, colors, space, useReducedMotion } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';

// The one way a status is drawn. Loudness follows how much it matters this minute: solid red
// for live, solid lime for soon and new, an outline for the rest.
const LOOK = {
  live: { bg: colors.live, fg: colors.onLive },
  ongoing: { bg: colors.live, fg: colors.onLive },
  soon: { bg: colors.mark, fg: colors.onMark },
  justAdded: { bg: colors.mark, fg: colors.onMark },
  fewLeft: { bg: colors.mark, fg: colors.onMark },
  exclusive: { bg: colors.forest, fg: '#FFFFFF' },
  cancelled: { bg: colors.danger, fg: colors.bgBase },
  postponed: { bg: colors.warning, fg: colors.bgBase },
};

// Only something live moves, and only gently.
function LiveDot() {
  const a = useBreath(true, 0.35);
  return <Animated.View style={[styles.dot, { opacity: a }]} />;
}

export function statusText(status, t, language) {
  const until = status.until && language ? new Intl.DateTimeFormat(intlLocale(language), { timeZone: 'Africa/Algiers', day: 'numeric', month: 'long' }).format(new Date(Date.parse(status.until) - 1)) : null;
  if (status.id === 'soon') {
    return status.mins < 60 ? t('ev.inMins', { n: status.mins }) : t('ev.inHours', { n: Math.round(status.mins / 60) });
  }
  if (status.id === 'upcoming') return status.days === 1 ? t('ev.tomorrow') : t('ev.inDays', { n: status.days });
  if (status.id === 'ongoing' && status.days > 10 && until) return t('ev.untilDay', { date: until }); // "day 50 of 55" helps nobody
  if (status.id === 'ongoing') return t('ev.dayOf', { n: status.day, total: status.days });
  if (status.id === 'fewLeft') return t('ev.fewLeft', { n: status.left });
  return t(`ev.${status.id}`);
}

export function EventStatus({ status, onPhoto, style }) {
  const { t, language } = useLocale();
  if (!status) return null;
  const look = LOOK[status.id] ?? (onPhoto ? { bg: colors.glass, fg: colors.onPhoto } : { fg: colors.textLo, line: colors.lineStrong });
  return (
    <View style={[styles.badge, look.bg ? { backgroundColor: look.bg, borderColor: look.bg } : { borderColor: look.line }, style]}>
      {status.id === 'live' || status.id === 'ongoing' ? <LiveDot /> : null}
      <AppText variant="caption" color={look.fg} numberOfLines={1}>{statusText(status, t, language)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 3, paddingHorizontal: space.sm, minHeight: 24 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.onLive },
});
