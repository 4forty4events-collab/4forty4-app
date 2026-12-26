import React from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AppText, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { eventsAt } from '../../lib/organisers/organisersRepository';
import { EventRow } from './EventRow';

// A place's own page: what is coming up there. Absent when nothing is.
export function EventsHere({ venueId, onOpen }) {
  const { t } = useLocale(); const { data } = useQuery({ queryKey: ['eventsAt', venueId], queryFn: () => eventsAt(venueId), enabled: !!venueId, staleTime: 5 * 60e3 });
  if (!data?.length) return null;
  return <View style={{ marginTop: space.xl }}><AppText variant="heading" accessibilityRole="header">{t('exc.here')}</AppText>{data.map((e) => <EventRow key={e.id} event={e} onPress={onOpen} />)}</View>;
}
