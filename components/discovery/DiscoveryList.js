import React, { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { View, FlatList, useWindowDimensions, StyleSheet } from 'react-native';
import { ExperienceCard } from './ExperienceCard';
import { ShelfRevealContext } from './LazyShelf';
import { useDiscovery } from '../../lib/discovery/hooks/useDiscovery';
import { useSession } from '../../providers/SessionProvider';
import { AddToTripSheet } from '../coordination/AddToTripSheet';
import { AppText, colors, space, useLayout, columnsFor, CONTENT_MAX } from '../../lib/theme';
import { Button } from '../ui/Button';
import { useSaveToggle } from '../../lib/useSaveToggle';
import { useNavigation } from '@react-navigation/native';
import { GuestSaveToast } from '../ui/GuestSaveToast';
import { Spinner } from '../ui/Spinner';
import { useLocale } from '../../providers/LocaleProvider';

// How far below the fold a shelf is mounted (px). Big enough that covers finish loading
// before the shelf slides into view; quantized so scrolling only bumps the reveal line in
// coarse steps rather than on every frame.
const REVEAL_BUFFER = 600;
const REVEAL_STEP = 300;
const FILL_MIN = 12; // with a device-side filter, keep loading pages until this many show
const FILL_MAX_PAGES = 8; // ...but never auto-load more than this many pages for one query

// The main vertical discovery surface: a DiscoveryQuery in, an infinitely
// paginated, cached list out. Handles loading / empty / error / end-of-list and
// pull-to-refresh so screens don't reimplement any of it. `ListHeaderComponent`
// lets a screen mount chrome (filters, shelves) above the list in the same scroll.
// Raw transport errors ("TypeError: Failed to fetch") mean nothing to a traveller.
function friendlyLoadError(error, t) {
  const m = String(error?.message ?? '');
  if (/fetch|network|timeout|offline|Load failed/i.test(m)) return t('near.offline');
  return t('near.broke');
}

export function DiscoveryList({
  query,
  onPressItem,
  ListHeaderComponent,
  emptyText,
  contentContainerStyle,
  enableAddToTrip = false,
  lazyShelves = false,
  maxColumns,
  highlightKey = null,   // card to outline (map pin hovered or selected)
  scrollToKey = null,    // card to bring into view (map pin clicked)
  onHoverItem,           // card hovered/focused -> the map highlights its pin
  filterItems = null,    // optional client-side filter (e.g. Search's "Open now")
}) {
  const listRef = useRef(null);
  const { t } = useLocale();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const { height: winH } = useWindowDimensions();
  // Desktop: the list becomes a grid of cards inside a centred content measure.
  // Phones keep one full-width card per row.
  const { isDesktop, contentW, gutter } = useLayout();
  const side = isDesktop && maxColumns !== 1 ? gutter + Math.max(0, (contentW - CONTENT_MAX) / 2) : 0;
  const GRID_GAP = 20;
  const cols = isDesktop ? Math.min(maxColumns ?? 5, columnsFor(contentW - side * 2, 280, GRID_GAP, 5)) : 1;
  const colW = cols > 1 ? Math.floor((contentW - side * 2 - GRID_GAP * (cols - 1)) / cols) : null;
  const [tripTarget, setTripTarget] = useState(null); // venue/event to add via the sheet
  // Reveal lines for lazy header shelves (both monotonic): mountY leads by a buffer so covers
  // preload off-screen; showY is the true viewport bottom so entrance fades play on real entry.
  const [reveal, setReveal] = useState({ mountY: winH + REVEAL_BUFFER, showY: winH });
  const onReveal = useCallback((e) => {
    const { contentOffset, layoutMeasurement } = e.nativeEvent;
    const vp = contentOffset.y + layoutMeasurement.height;
    const mountY = Math.ceil((vp + REVEAL_BUFFER) / REVEAL_STEP) * REVEAL_STEP;
    const showY = Math.ceil(vp / REVEAL_STEP) * REVEAL_STEP;
    setReveal((prev) => (
      mountY > prev.mountY || showY > prev.showY
        ? { mountY: Math.max(prev.mountY, mountY), showY: Math.max(prev.showY, showY) }
        : prev
    ));
  }, []);
  const { isSaved, toggle, guestNote, dismissNote } = useSaveToggle();
  const navigation = useNavigation();
  const {
    items: allItems, isLoading, isError, error, refetch, isRefetching,
    fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError,
  } = useDiscovery(query);
  const items = useMemo(() => (filterItems ? (allItems ?? []).filter(filterItems) : allItems), [allItems, filterItems]);
  // A filter applied on the device (e.g. Open now) can empty a whole page; the list then never
  // grows, onEndReached never fires and 'No results' shows while the server has more. Keep
  // pulling pages until there is a screenful or the server says there are no more.
  // Capped per query, so a filter that matches almost nothing (Open now at 3am) can't walk the
  // whole catalogue; past the cap the user scrolls or sees the honest empty state.
  const autoFill = useRef({ query: null, n: 0 });
  if (autoFill.current.query !== query) autoFill.current = { query, n: 0 };
  const filling = !!filterItems && hasNextPage && !isFetchNextPageError
    && (items?.length ?? 0) < FILL_MIN && autoFill.current.n < FILL_MAX_PAGES;
  useEffect(() => {
    if (filling && !isFetchingNextPage && !isLoading) {
      autoFill.current.n += 1;
      fetchNextPage();
    }
  }, [filling, isFetchingNextPage, isLoading, fetchNextPage]);

  // A pin was clicked on the map: bring its card into view.
  useEffect(() => {
    if (!scrollToKey || cols !== 1) return;
    const index = items.findIndex((it) => `${it.kind}-${it.id}` === scrollToKey);
    if (index >= 0) listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
  }, [scrollToKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onEndReached = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const renderItem = useCallback(
    ({ item }) => {
      const card = (
        <ExperienceCard
          item={item}
          width={colW ?? undefined}
          imageHeight={colW ? Math.round(colW * 0.62) : undefined}
          onPress={() => onPressItem?.(item)}
          onAddToTrip={enableAddToTrip ? setTripTarget : undefined}
          saved={isSaved(item)}
          onToggleSave={toggle}
          highlighted={highlightKey === `${item.kind}-${item.id}`}
          onHover={onHoverItem}
        />
      );
      return colW ? <View style={{ width: colW, marginBottom: GRID_GAP }}>{card}</View> : card;
    },
    [onPressItem, enableAddToTrip, colW, isSaved, toggle, highlightKey, onHoverItem],
  );

  // Footer states: loading more / couldn't load more (with retry) / the end of the list.
  const footer = isFetchingNextPage ? (
    <Spinner style={styles.footer} color={colors.textLo} accessibilityLabel={t('list.loadingMore')} />
  ) : isFetchNextPageError && items.length > 0 ? (
    <View style={styles.footerNote}>
      <AppText variant="meta" color={colors.textLo} style={styles.centerText}>{t('list.moreFailed')}</AppText>
      <Button label={t('err.retry')} variant="secondary" full={false} onPress={() => fetchNextPage()} />
    </View>
  ) : !hasNextPage && items.length > 0 && !isLoading ? (
    <View style={styles.footerNote} accessibilityLiveRegion="polite">
      <AppText variant="meta" color={colors.textLo} style={styles.centerText}>{t('list.end', { n: items.length })}</AppText>
    </View>
  ) : null;

  const empty = isLoading || filling ? (
    <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
  ) : isError ? (
    <View style={styles.center}>
      <AppText variant="bodySemi" style={styles.centerText}>{t('near.loadFail')}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.centerText}>{friendlyLoadError(error, t)}</AppText>
      <Button label={t('err.retry')} variant="secondary" full={false} onPress={() => refetch()} />
    </View>
  ) : (
    <View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.centerText}>{emptyText ?? t('near.empty')}</AppText></View>
  );

  return (
    <ShelfRevealContext.Provider value={lazyShelves ? reveal : { mountY: Infinity, showY: Infinity }}>
      <FlatList
        ref={listRef}
        onScrollToIndexFailed={({ index }) => setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: false }), 120)}
        key={`cols-${cols}`}
        numColumns={cols}
        columnWrapperStyle={cols > 1 ? { gap: GRID_GAP, paddingHorizontal: side } : undefined}
        data={items}
        keyExtractor={(it) => `${it.kind}-${it.id}`}
        renderItem={renderItem}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        refreshing={isRefetching}
        onRefresh={refetch}
        {...(lazyShelves ? { onScroll: onReveal, scrollEventThrottle: 32 } : {})}
        contentContainerStyle={[styles.content, contentContainerStyle]}
        style={styles.list}
      />
      <GuestSaveToast visible={guestNote} onSignIn={() => { dismissNote(); navigation.navigate('SignIn'); }} />
      {enableAddToTrip && (
        <AddToTripSheet
          visible={!!tripTarget}
          onClose={() => setTripTarget(null)}
          userId={userId}
          venue={tripTarget ? { id: tripTarget.id, name: tripTarget.title, kind: tripTarget.kind } : null}
        />
      )}
    </ShelfRevealContext.Provider>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  // Vertical padding only — cards own their horizontal margin, so header shelves
  // can bleed edge-to-edge without fighting a shared horizontal inset.
  content: { paddingVertical: space.sm },
  center: { paddingVertical: space.huge, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, gap: space.base },
  centerText: { textAlign: 'center' },
  footer: { paddingVertical: space.lg },
  footerNote: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
});
