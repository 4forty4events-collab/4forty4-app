import React, { useCallback, useState } from 'react';
import {
  View, Image, FlatList, TouchableOpacity, Pressable, ActivityIndicator, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useSession } from '../providers/SessionProvider';
import { normalizeVenue, normalizeEvent } from '../lib/feed';
import { fetchSavedItems } from '../lib/saves';
import { fetchGuestSavedItems } from '../lib/guestSaves';
import { readSnapshot, writeSnapshot } from '../lib/offline/offlinePack';
import { OfflineBanner } from '../components/offline/OfflineBanner';
import { CATEGORY_COLORS } from '../lib/categories';
import { useCollections, useCreateCollection } from '../lib/collections/hooks';
import { AppText, colors, space, radius, useLayout, columnsFor, CONTENT_MAX } from '../lib/theme';
import { CoverImage } from '../components/ui/CoverImage';
import { Button } from '../components/ui/Button';
import { Scrim } from '../components/ui/Scrim';
import { Icon } from '../components/ui/Icon';
import { SavedItemMenu } from '../components/saved/SavedItemMenu';
import { AddToCollectionSheet } from '../components/collections/AddToCollectionSheet';
import { CollectionFormModal } from '../components/collections/CollectionFormModal';
import { useLocale } from '../providers/LocaleProvider';

const TABS = [
  { key: 'favorite', label: 'Favorites' },
  { key: 'wishlist', label: 'Wishlist' },
  { key: 'collections', label: 'Collections' },
];

function SavedTile({ item, onOpen, onMenu, width }) {
  const { t } = useLocale();
  const catColor = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  return (
    <Pressable style={[styles.tile, width ? { width, flex: 0 } : null]} onPress={onOpen} accessibilityRole="link" accessibilityLabel={item.title}>
      {item.imageUrl ? (
        <CoverImage uri={item.imageUrl} style={styles.tileImage} fallbackColor={catColor} label={item.category ?? 'place'} />
      ) : (
        <View style={[styles.tileImage, styles.tileFallback, { backgroundColor: catColor }]}>
          <AppText variant="label" color="#FFFFFF">{item.category ?? 'place'}</AppText>
        </View>
      )}
      <Scrim style={{ top: '40%' }} />
      <View style={styles.tilePillRow}>
        <View style={styles.kindPill}>
          <AppText variant="caption" color={colors.textHi}>{item.savedPinned ? '★ ' : ''}{item.kind === 'event' ? t('place.kindEvent') : t('place.kindPlace')}</AppText>
        </View>
        {onMenu ? (
          <Pressable accessibilityRole="button" style={styles.menuBtn} onPress={onMenu} hitSlop={6} accessibilityLabel={`Actions for ${item.title}`}>
            <Icon name="more" size={18} color={colors.textHi} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.tileCaption}>
        <AppText variant="bodySemi" numberOfLines={2}>{item.title}</AppText>
      </View>
    </Pressable>
  );
}

function CollectionCard({ collection, onPress }) {
  return (
    <TouchableOpacity style={styles.colCard} onPress={onPress}>
      <AppText variant="display" style={styles.colEmoji}>{collection.emoji ?? '📁'}</AppText>
      <View style={{ flex: 1 }}>
        <AppText variant="bodySemi" numberOfLines={1}>{collection.is_pinned ? '★ ' : ''}{collection.name}</AppText>
        <AppText variant="label" color={colors.textLo}>{collection.count} {collection.count === 1 ? 'place' : 'places'}</AppText>
      </View>
      <Icon name="chevronRight" size={18} color={colors.textMute} />
    </TouchableOpacity>
  );
}

export default function SavedScreen({ navigation }) {
  // Phones: two columns. Desktop: as many ~230 px tiles as the measure holds.
  const { isDesktop, contentW, gutter } = useLayout();
  const measure = Math.min(contentW - gutter * 2, CONTENT_MAX);
  const cols = isDesktop ? columnsFor(measure, 230, space.md, 6) : 2;
  const tileW = isDesktop ? Math.floor((measure - space.md * (cols - 1)) / cols) : null;
  const { session, loading: sessionLoading, mergedSaves, clearMergedSaves } = useSession();
  const { t } = useLocale();
  const userId = session?.user?.id ?? null;

  const [tab, setTab] = useState('favorite');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [offlineAt, setOfflineAt] = useState(null); // showing this device's copy (load failed)

  const [menuItem, setMenuItem] = useState(null);   // SavedItemMenu target
  const [collectItem, setCollectItem] = useState(null); // AddToCollectionSheet target
  const [createOpen, setCreateOpen] = useState(false);

  const { data: collections = [], isLoading: colLoading } = useCollections(userId);
  const createCollection = useCreateCollection(userId);

  const isListTab = tab === 'favorite' || tab === 'wishlist';

  const load = useCallback(async () => {
    if (!isListTab || sessionLoading) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    const uid = session?.user?.id ?? 'guest';
    try {
      // Guests see what they saved on this device (moved into the account on sign-in).
      const data = session
        ? await fetchSavedItems(session.user.id, normalizeVenue, normalizeEvent, { list: tab })
        : await fetchGuestSavedItems(normalizeVenue, normalizeEvent, { list: tab });
      setItems(data);
      setOfflineAt(null);
      writeSnapshot(uid, `saved.${tab}`, data); // the copy shown if a later load fails
    } catch (e) {
      const snap = await readSnapshot(uid, `saved.${tab}`);
      if (snap) { setItems(snap.data); setOfflineAt(snap.savedAt); }
      else setError(e.message ?? 'Could not load your saves');
    } finally {
      setLoading(false);
    }
  }, [session, sessionLoading, tab, isListTab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));


  const emptyText = tab === 'wishlist'
    ? t('travel.emptyWishlist')
    : t('travel.emptySaved');

  // One line under the header: device saves for guests, or the result of the merge.
  const savedBanner = !session ? (
    <View style={styles.banner}>
      <AppText variant="label" color={colors.textLo} style={{ flex: 1 }}>{t('travel.deviceSavesBanner')}</AppText>
      <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('SignIn')} hitSlop={8}>
        <AppText variant="bodySemi" color={colors.accent2}>{t('travel.signIn')}</AppText>
      </TouchableOpacity>
    </View>
  ) : mergedSaves ? (
    <View style={styles.banner} role="status" aria-live="polite">
      <AppText variant="label" color={colors.textHi} style={{ flex: 1 }}>{mergedSaves === 1 ? t('travel.mergedOne') : t('travel.mergedMany', { n: mergedSaves })}</AppText>
      <TouchableOpacity accessibilityRole="button" onPress={clearMergedSaves} hitSlop={8}>
        <AppText variant="bodySemi" color={colors.textLo}>{t('travel.dismiss')}</AppText>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <AppText variant="title">Saved</AppText>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
        <TouchableOpacity style={styles.calendarBtn} onPress={() => navigation.navigate('Offline')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('off.title')}>
          <Icon name="download" size={20} color={colors.textHi} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.calendarBtn} onPress={() => navigation.navigate('Calendar')} hitSlop={8}>
          <Icon name="calendar" size={20} color={colors.textHi} />
        </TouchableOpacity>
        </View>
      </View>

      <View style={styles.segment}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.key} style={[styles.segmentItem, tab === t.key && styles.segmentItemActive]} onPress={() => setTab(t.key)}>
            <AppText variant="label" color={tab === t.key ? colors.textHi : colors.textLo}>{t.label}</AppText>
          </TouchableOpacity>
        ))}
      </View>

      {savedBanner}
      {isListTab ? <OfflineBanner savedAt={offlineAt} /> : null}

      {tab === 'collections' && !session ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('travel.collectionsGuest')}</AppText>
          <Button label={t('travel.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
        </View>
      ) : tab === 'collections' ? (
        colLoading ? (
          <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" size="large" color={colors.accent} /></View>
        ) : (
          <FlatList
            key="collections"
            style={styles.list}
            data={collections}
            keyExtractor={(c) => c.id}
            contentContainerStyle={styles.colListContent}
            ListHeaderComponent={
              <TouchableOpacity style={styles.newCol} onPress={() => setCreateOpen(true)}>
                <Icon name="plus" size={18} color={colors.accent} />
                <AppText variant="bodySemi" color={colors.accent}>New collection</AppText>
              </TouchableOpacity>
            }
            ListEmptyComponent={
              <AppText variant="body" color={colors.textLo} style={styles.colEmpty}>Group places into lists like “Date night” or “Weekend in Algiers”.</AppText>
            }
            renderItem={({ item: c }) => (
              <CollectionCard collection={c} onPress={() => navigation.navigate('CollectionDetail', { collection: c })} />
            )}
          />
        )
      ) : loading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel="Loading" size="large" color={colors.accent} /></View>
      ) : error ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{error}</AppText>
          <Button label="Retry" variant="secondary" full={false} onPress={load} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{emptyText}</AppText>
        </View>
      ) : (
        <FlatList
          key={`saved-grid-${cols}`}
          style={styles.list}
          data={items}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          numColumns={cols}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.listContent, isDesktop && { paddingHorizontal: gutter, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' }]}
          renderItem={({ item }) => (
            <SavedTile
              item={item}
              width={tileW}
              onOpen={() => navigation.navigate('ListingDetail', { item })}
              onMenu={session ? () => setMenuItem(item) : undefined}
            />
          )}
        />
      )}

      <SavedItemMenu
        visible={!!menuItem}
        onClose={() => setMenuItem(null)}
        userId={userId}
        item={menuItem}
        list={tab}
        onChanged={load}
        onAddToCollection={(it) => setCollectItem(it)}
      />
      <AddToCollectionSheet
        visible={!!collectItem}
        onClose={() => setCollectItem(null)}
        userId={userId}
        item={collectItem}
      />
      <CollectionFormModal
        visible={createOpen}
        submitting={createCollection.isPending}
        onSubmit={(data) => createCollection.mutate(data, { onSuccess: () => setCreateOpen(false) })}
        onClose={() => setCreateOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.base, marginBottom: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.base },
  centerText: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.base, paddingBottom: space.sm },
  calendarBtn: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', marginHorizontal: space.base, marginBottom: space.sm, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radius.sm },
  segmentItemActive: { backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line },
  list: { flex: 1 },
  listContent: { padding: space.base, gap: space.md },
  column: { gap: space.md },
  colListContent: { padding: space.base, gap: space.sm },
  newCol: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, paddingHorizontal: space.base, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, borderStyle: 'dashed', marginBottom: space.sm },
  colEmpty: { textAlign: 'center', marginTop: space.xl, paddingHorizontal: space.lg },
  colCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  colEmoji: { width: 44, textAlign: 'center' },
  tile: { flex: 1, aspectRatio: 0.82, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  tileImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  tileFallback: { alignItems: 'center', justifyContent: 'center' },
  tilePillRow: { position: 'absolute', top: space.sm, left: space.sm, right: space.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kindPill: { backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  menuBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, alignItems: 'center', justifyContent: 'center' },
  tileCaption: { position: 'absolute', left: space.md, right: space.md, bottom: space.md },
});
