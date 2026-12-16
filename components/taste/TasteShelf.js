// "For you" on Discover — for guests and members alike. Places in the kinds they
// actually save, plan and open (lib/taste), excluding what they already know, ranked by
// rating × review count, nearest first when location is on. The subtitle says why.
// No history (fewer than 3 places) or switched off → no shelf; nothing is guessed.
import React, { useMemo } from 'react';
import { ShelfView } from '../discovery/ShelfView';
import { useDiscovery } from '../../lib/discovery/hooks/useDiscovery';
import { createQuery } from '../../lib/discovery/query';
import { useTaste } from '../../lib/taste/useTaste';
import { useLocale } from '../../providers/LocaleProvider';
import { tasteCats } from './TasteNote';

export function TasteShelf({ market, coords, onPressItem }) {
  const { t, language } = useLocale();
  const { taste } = useTaste();
  const query = useMemo(() => (taste ? createQuery({
    market, categories: taste.top, kinds: ['venue'], sort: 'trending', limit: 30,
    near: coords ? { lat: coords.lat, lng: coords.lng, radiusM: 6000 } : null,
  }) : null), [market, taste?.top?.join(','), coords?.lat, coords?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = useDiscovery(query ?? createQuery({ market, limit: 1 }), { enabled: !!query, staleTime: 120_000 });
  const items = useMemo(() => {
    if (!taste) return [];
    const known = new Set(taste.knownIds);
    return (res.items ?? []).filter((it) => !known.has(it.id)).slice(0, 12);
  }, [res.items, taste]);
  if (!taste || (!res.isLoading && items.length === 0)) return null;
  return (
    <ShelfView
      title={t('taste.shelfTitle')}
      subtitle={t(`taste.shelfSub_${taste.why}`, { cats: tasteCats(taste, t, language) })}
      items={items}
      isLoading={res.isLoading}
      onPressItem={onPressItem}
    />
  );
}
