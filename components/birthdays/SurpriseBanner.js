import React from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { usePublicProfile } from '../../lib/social/hooks';
import { useRevealSurprise } from '../../lib/birthdays';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

// On a surprise outing: who it's for, that they can't see it, and (for the organiser)
// the one way to end it. Revealing asks first, because it can't be undone.
export function SurpriseBanner({ trip, isOwner }) {
  const { t } = useLocale();
  const { data: who } = usePublicProfile(trip?.isSurprise ? trip.honoreeId : null);
  const reveal = useRevealSurprise(trip?.id);
  if (!trip?.isSurprise) return null;
  const name = who?.name ?? who?.full_name ?? t('bd.friend');
  const ask = () => Alert.alert(t('bd.revealConfirm', { name }), t('bd.revealConfirmBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('bd.reveal', { name }), onPress: () => reveal.mutate(undefined, { onError: (e) => Alert.alert(t('bd.reveal', { name }), String(e?.message ?? e)) }) },
  ]);
  return (
    <View style={styles.wrap} role="note">
      <View style={styles.head}>
        <Icon name="gift" size={22} color={colors.onMark} />
        <AppText variant="heading" color={colors.onMark} style={{ flex: 1 }}>{t('bd.surpriseFor', { name })}</AppText>
      </View>
      <AppText variant="meta" color={colors.onMark}>{isOwner ? t('bd.surpriseBody', { name }) : t('bd.surpriseBodyMember', { name })}</AppText>
      {isOwner ? (
        <Button full={false} variant="primary" label={reveal.isPending ? t('bd.revealing') : t('bd.reveal', { name })} disabled={reveal.isPending} onPress={ask} style={styles.btn} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: space.base, marginTop: space.base, padding: space.base, gap: space.sm, backgroundColor: colors.mark, borderRadius: radius.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn: { alignSelf: 'flex-start', marginTop: 2 },
});
