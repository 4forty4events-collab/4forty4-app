import React from 'react';
import { View } from 'react-native';
import { useDrops, useDrop } from '../../lib/discovery/hooks/useDrops';
import { DropHero } from './DropHero';

// Each drop owns its countdown, realtime count and claim, so several can be open at once.
function DropCard({ drop }) {
  return <DropHero state={useDrop(drop)} />;
}

export function InlineDrop({ market }) {
  const { drops, loading } = useDrops(market);
  if (loading || drops.length === 0) return null;
  return <View>{drops.map((d) => <DropCard key={d.id} drop={d} />)}</View>;
}
