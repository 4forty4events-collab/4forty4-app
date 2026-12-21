import React from 'react';
import { useRecentlyViewed } from '../../lib/discovery/hooks/useRecentlyViewed';
import { ShelfView } from './ShelfView';
import { useLocale } from '../../providers/LocaleProvider';

// User history shelf. Same look as the query-backed shelves, but its data is the
// interactions table (not the discover RPC), so it renders through ShelfView
// directly. Hidden when signed-out or empty.
export function RecentlyViewedShelf({ userId, market, onPressItem }) {
  const { t } = useLocale();
  const { data: items, isLoading } = useRecentlyViewed(userId, market);
  return (
    <ShelfView
      title={t('pp.recent')}
      subtitle={t('pp.recentSub')}
      items={items}
      isLoading={isLoading}
      onPressItem={onPressItem}
    />
  );
}
