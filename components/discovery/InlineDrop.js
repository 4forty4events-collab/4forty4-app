import React from 'react';
import { View } from 'react-native';
import { useDrops, useDrop } from '../../lib/discovery/hooks/useDrops';
import { DropHero } from './DropHero';
import { useNavigation } from '@react-navigation/native';
import { Button } from '../ui/Button';
import { useLocale } from '../../providers/LocaleProvider';

// Each drop owns its countdown, realtime count and claim, so several can be open at once.
function DropCard({ drop }) {
  const navigation = useNavigation(); const { t } = useLocale(); const kind = drop.eventId ? 'event' : drop.venueId ? 'venue' : null;
  // An exclusive belongs to a real place or event: the way to it stands under the card.
  return <View><DropHero state={useDrop(drop)} />{kind ? <Button full={false} variant="ghost" label={t(kind === 'event' ? 'exc.dropEvent' : 'exc.dropPlace')} onPress={() => navigation.navigate('ListingDetail', { kind, id: drop.eventId ?? drop.venueId })} /> : null}</View>;
}

export function InlineDrop({ market }) {
  const { drops, loading } = useDrops(market);
  if (loading || drops.length === 0) return null;
  return <View>{drops.map((d) => <DropCard key={d.id} drop={d} />)}</View>;
}
