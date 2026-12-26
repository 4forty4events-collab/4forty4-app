import React, { useCallback } from 'react';
import { leave } from '../lib/leave';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { DailyPulse } from '../components/discovery/DailyPulse';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { colors } from '../lib/theme';
import { useLocale } from '../providers/LocaleProvider';

export default function DailyPulseScreen({ navigation }) {
  const { market } = useMarket();
  const { t } = useLocale();
  const onPressEvent = useCallback((event) => navigation.navigate('ListingDetail', { id: event.id, kind: 'event' }), [navigation]);
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('ev.events')} onBack={() => leave(navigation)} />
      <DailyPulse market={market} onPressEvent={onPressEvent} onExplore={() => navigation.navigate('Now')} onTrips={() => navigation.navigate('Excursions')} onPlan={() => navigation.navigate('Architect')} onOrganisers={() => navigation.navigate('Organisers')} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, height: '100%', backgroundColor: colors.bgBase } });
