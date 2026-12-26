import React, { useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { errorText } from '../../lib/i18n/errors';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { useUpcomingBirthdays, useCreateSurprise } from '../../lib/birthdays';
import { Avatar } from '../social/PostCard';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Appear } from '../motion';

// Friends' birthdays in the next two weeks, on the Outings tab, because the useful thing
// to do with a birthday is to plan something. Shown only when there is a real one: a
// friend (mutual follow) who chose to share their day and month. No year, no age.
//
// "Plan a surprise" makes an outing they can't see; you invite the others, decide where to
// go together, and bring them in when you're ready. "Send wishes" appears on the day.
export function BirthdaysAhead({ userId, market, navigation }) {
  const { t } = useLocale();
  const { data } = useUpcomingBirthdays(userId);
  const create = useCreateSurprise(userId);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const people = data?.available ? data.people : [];
  if (!people.length) return null;

  const when = (p) => {
    if (p.daysUntil === 0) return t('bd.today');
    if (p.daysUntil === 1) return t('bd.tomorrow');
    const d = new Date(`${p.onDate}T12:00:00`).toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
    return t('bd.onDay', { day: d, n: p.daysUntil });
  };

  const plan = async (p, surprise) => {
    setError(null); setBusy(`${p.id}:${surprise}`);
    try {
      const trip = await create.mutateAsync({ surprise, honoreeId: p.id, title: t('bd.outingTitle', { name: p.name ?? t('bd.friend') }), date: p.onDate, market });
      navigation.navigate('TripWorkspace', { tripId: trip.id, title: trip.title, myRole: 'owner', justCreated: true });
    } catch (e) {
      setError(errorText(e, t) || t('bd.couldNotPlan'));
    } finally { setBusy(null); }
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="title" accessibilityRole="header">{t('bd.title')}</AppText>
      <AppText variant="meta" color={colors.textLo}>{t('bd.sub')}</AppText>
      {people.map((p, i) => (
        <Appear key={p.id} index={i} style={styles.row}>
          <Pressable onPress={() => navigation.navigate('PublicProfile', { userId: p.id })} accessibilityRole="link" accessibilityLabel={p.name ?? t('bd.friend')} style={styles.who}>
            <Avatar url={p.avatarUrl} name={p.name} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="heading" numberOfLines={1}>{p.name ?? t('bd.friend')}</AppText>
              <View style={styles.whenRow}>
                {p.daysUntil === 0 ? <View style={styles.todayMark}><AppText variant="caption" color={colors.onMark}>{when(p)}</AppText></View>
                  : <AppText variant="meta" color={colors.textLo}>{when(p)}</AppText>}
              </View>
            </View>
          </Pressable>
          <View style={styles.actions}>
            <Button full={false} variant="secondary" icon="gift" label={busy === `${p.id}:true` ? t('bd.planning') : t('bd.plan')} disabled={!!busy} onPress={() => plan(p, true)} />
            <Button full={false} variant="secondary" icon="people" label={busy === `${p.id}:false` ? t('bd.planning') : t('bd.celebrate')} disabled={!!busy} onPress={() => plan(p, false)} />
            {p.daysUntil === 0 ? (
              <Pressable onPress={() => navigation.navigate('DmThread', { otherUserId: p.id, otherName: p.name, draft: t('bd.wish', { name: p.name ?? '' }) })} accessibilityRole="button" style={styles.link} hitSlop={6}>
                <Icon name="send" size={16} color={colors.accent2} />
                <AppText variant="label" color={colors.accent2}>{t('bd.wishes')}</AppText>
              </Pressable>
            ) : null}
          </View>
        </Appear>
      ))}
      {error ? <AppText variant="meta" color={colors.danger} role="alert">{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.xl, gap: space.xs },
  row: { paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line, gap: space.sm },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  whenRow: { flexDirection: 'row', marginTop: 2 },
  todayMark: { backgroundColor: colors.mark, borderRadius: radius.sm, paddingHorizontal: 7, paddingVertical: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.md, paddingStart: 44 + space.md },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
});
