import React, { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { View, FlatList, ActivityIndicator, useWindowDimensions, StyleSheet } from 'react-native';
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

// How far below the fold a shelf is mounted (px). Big enough that covers finish loading
// before the shelf slides into view; quantized so scrolling only bumps the reveal line in
// coarse steps rather than on every frame.
const REVEAL_BUFFER = 600;
const REVEAL_STEP = 300;

// The main vertical discovery surface: a DiscoveryQuery in, an infinitely
// paginated, cached list out. Handles loading / empty / error / end-of-list and
// pull-to-refresh so screens don't reimplement any of it. `ListHeaderComponent`
// lets a screen mount chrome (filters, shelves) above the list in the same scroll.
// Raw transport errors ("TypeError: Failed to fetch") mean nothing to a traveller.
function friendlyLoadError(error) {
  const m = String(error?.message ?? '');
  if (/fetch|network|timeout|offline|Load failed/i.test(m)) return 'Purday could not be reached. Check your connection and try again.';
  return 'Something went wrong on our side. Try again in a moment.';
}

export function DiscoveryList({
  query,
  onPressItem,
  ListHeaderComponent,
  emptyText = 'Nothing here yet.',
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
    fetchNextPage, hasNextPage, isFetchingNextPage,
  } = useDiscovery(query);
  const items = useMemo(() => (filterItems ? (allItems ?? []).filter(filterItems) : allItems), [allItems, filterItems]);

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

  const footer = isFetchingNextPage ? (
    <ActivityIndicator accessibilityLabel="Loading" style={styles.footer} color={colors.textLo} />
  ) : null;

  const empty = isLoading ? (
    <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" size="large" color={colors.accent} /></View>
  ) : isError ? (
    <View style={styles.center}>
      <AppText variant="bodySemi" style={styles.centerText}>{"Couldn't load places"}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.centerText}>{friendlyLoadError(error)}</AppText>
      <Button label="Retry" variant="secondary" full={false} onPress={() => refetch()} />
    </View>
  ) : (
    <View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.centerText}>{emptyText}</AppText></View>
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
});
