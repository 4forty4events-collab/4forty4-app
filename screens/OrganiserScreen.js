import React, { useEffect } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, StyleSheet, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useLocale } from '../providers/LocaleProvider';
import { getOrganiser } from '../lib/organisers/organisersRepository';
import { AppText, colors, space, useLayout } from '../lib/theme';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Button } from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';
import { EventRow } from '../components/events/EventRow';

// One organiser: how to reach them, and what they have coming up on Purday.
export default function OrganiserScreen({ navigation, route }) {
  const id = route.params?.organiserId; const { t } = useLocale(); const { gutter } = useLayout();
  const { data: o, isPending, isError, refetch } = useQuery({ queryKey: ['organiser', id], queryFn: () => getOrganiser(id), enabled: !!id });
  useEffect(() => { if (o) navigation.setOptions({ title: o.name }); }, [o, navigation]);
  const open = (u) => Linking.openURL(u).catch(() => {});
  const ways = !o ? [] : [
    o.website && ['site', 'globe', o.website], o.phone && ['call', 'phone', `tel:${o.phone.replace(/[^\d+]/g, '')}`],
    o.instagram && ['instagram', 'camera', `https://www.instagram.com/${o.instagram}/`], o.facebook && ['facebook', 'globe', o.facebook],
  ].filter(Boolean);
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <ScreenHeader title={o?.name ?? t('org.title')} onBack={() => leave(navigation, 'Organisers')} />
      {isPending ? <Spinner color={colors.accent} style={styles.gap} /> : isError || !o ? (
        <View style={[styles.body, { paddingHorizontal: gutter }]}><AppText variant="body" color={colors.textLo}>{t(isError ? 'ev.errBody' : 'org.gone')}</AppText><Button full={false} label={t(isError ? 'voice.retry' : 'ev.whoA')} onPress={() => (isError ? refetch() : navigation.navigate('Organisers'))} /></View>
      ) : (
        <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: gutter }]}>
          <AppText variant="body" color={colors.textLo}>{[t(`org.one_${o.kind}`), o.city].filter(Boolean).join(' · ')}</AppText>
          {o.tripsTo.length ? <AppText variant="body">{t('org.tripsTo', { places: o.tripsTo.join(', ') })}</AppText> : null}
          <View style={styles.ways}>
            {ways.map(([k, icon, url], i) => <Button key={k} full={false} variant={i ? 'secondary' : 'primary'} icon={icon} label={t(`org.${k}`)} onPress={() => open(url)} />)}
            {o.venueIds.length === 1 ? <Button full={false} variant="secondary" icon="pin" label={t('org.place')} onPress={() => navigation.navigate('ListingDetail', { id: o.venueIds[0], kind: 'venue' })} /> : null}
          </View>
          <AppText variant="heading" accessibilityRole="header" style={styles.h}>{t('org.upcoming')}</AppText>
          {o.events.length ? o.events.map((e) => <EventRow key={e.id} event={e} onPress={() => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} />) : <AppText variant="body" color={colors.textLo}>{t('org.nothing')}</AppText>}
          {o.past?.length ? <><AppText variant="heading" accessibilityRole="header" style={styles.h}>{t('exc.past')}</AppText>{o.past.map((e) => <EventRow key={e.id} event={e} onPress={() => navigation.navigate('ListingDetail', { id: e.id, kind: 'event' })} />)}</> : null}
          <View style={styles.mine}><AppText variant="bodySemi">{t('org.mine')}</AppText><AppText variant="body" color={colors.textLo}>{t('org.mineB')}</AppText><Button full={false} variant="ghost" style={styles.flush} label={t('org.mineA')} onPress={() => navigation.navigate('OrganizerHub')} /></View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, body: { width: '100%', maxWidth: 820, alignSelf: 'center', gap: space.md, paddingBottom: space.huge * 2, alignItems: 'stretch' },
  gap: { marginTop: space.xl }, ways: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, h: { marginTop: space.lg }, mine: { marginTop: space.xl, paddingTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 2, alignItems: 'flex-start' }, flush: { paddingHorizontal: 0 },
});
