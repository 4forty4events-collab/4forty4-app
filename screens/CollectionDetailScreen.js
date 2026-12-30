import React, { useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { CATEGORY_COLORS } from '../lib/categories';
import { AppText, colors, space, radius, useLayout, columnsFor, CONTENT_MAX } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Scrim } from '../components/ui/Scrim';
import {
  useCollections, useCollectionItems, useRenameCollection,
  useSetCollectionPinned, useDeleteCollection, useToggleCollectionItem,
  useSetCollectionPublic,
} from '../lib/collections/hooks';
import { CollectionFormModal } from '../components/collections/CollectionFormModal';
import { CoverImage } from '../components/ui/CoverImage';
import { shareContent, collectionLink } from '../lib/share';
import { useLocale } from '../providers/LocaleProvider';
import { errorText } from '../lib/i18n/errors';

function Tile({ item, width, onOpen, onRemove }) {
  const { t } = useLocale();
  const catColor = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
  return (
    <Pressable style={[styles.tile, { width }]} onPress={onOpen} accessibilityRole="link" accessibilityLabel={item.title}>
      {item.imageUrl ? (
        <CoverImage uri={item.imageUrl} style={styles.tileImage} fallbackColor={catColor} label={t(`now.c_${item.category ?? 'other'}`)} />
      ) : (
        <View style={[styles.tileImage, styles.tileFallback, { backgroundColor: catColor }]}>
          <AppText variant="label" color="#FFFFFF">{t(`now.c_${item.category ?? 'other'}`)}</AppText>
        </View>
      )}
      <Scrim style={{ top: '40%' }} />
      <TouchableOpacity accessibilityRole="button" style={styles.remove} onPress={onRemove} hitSlop={8} accessibilityLabel={t('sv.removeFrom', { t: item.title })}>
        <Icon name="close" size={15} color={colors.textHi} />
      </TouchableOpacity>
      <View style={styles.tileCaption}>
        <AppText variant="bodySemi" numberOfLines={2}>{item.title}</AppText>
      </View>
    </Pressable>
  );
}

// A single collection: its items as a grid, with rename / pin / delete in the header
// and per-tile removal. Reads the live collection meta from the cache (so a rename
// or count change reflects immediately) and falls back to the route param.
export default function CollectionDetailScreen({ route, navigation }) {
  const { t, isRTL } = useLocale();
  // Same grid as Saved: two columns on a phone, ~230 px tiles on a desktop.
  const { isDesktop, contentW, gutter } = useLayout();
  const measure = Math.min(contentW - gutter * 2, CONTENT_MAX);
  const cols = isDesktop ? columnsFor(measure, 230, space.md, 6) : 2;
  const tileW = Math.floor((measure - space.md * (cols - 1)) / cols);
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const passed = route.params?.collection;
  const collectionId = passed?.id;

  const { data: collections = [] } = useCollections(userId);
  const meta = useMemo(
    () => collections.find((c) => c.id === collectionId) ?? passed,
    [collections, collectionId, passed],
  );
  const { data: items = [], isLoading } = useCollectionItems(collectionId);
  const rename = useRenameCollection(userId);
  const setPinned = useSetCollectionPinned(userId);
  const del = useDeleteCollection(userId);
  const toggleItem = useToggleCollectionItem(userId);
  const setPublic = useSetCollectionPublic(userId);
  const [editOpen, setEditOpen] = useState(false);

  const onOpen = (item) => navigation.navigate('ListingDetail', { item });

  // Sharing makes the collection public (and mints its link the first time), so a private
  // one asks first; once public, the share sheet opens straight away.
  const onShare = () => {
    if (meta?.is_public) { doShare(); return; }
    Alert.alert(t('sv.shareQ'), t('sv.shareBody'), [
      { text: t('sv.cancel'), style: 'cancel' },
      { text: t('sv.shareGo'), onPress: doShare },
    ]);
  };
  const doShare = async () => {
    try {
      let slug = meta?.share_slug;
      if (!meta?.is_public || !slug) {
        slug = await setPublic.mutateAsync({ id: collectionId, isPublic: true });
      }
      if (slug) {
        const r = await shareContent({ title: meta?.name, text: t('sv.shareText', { n: meta?.name }), url: collectionLink(slug) });
        if (r === 'copied') Alert.alert(t('sv.copiedT'), t('sv.copied'));
      }
    } catch (e) {
      Alert.alert(t('sv.shareErr'), errorText(e, t));
    }
  };

  const fail = (e) => Alert.alert(t('sv.changeErr'), errorText(e, t));
  const onMakePrivate = () => setPublic.mutate({ id: collectionId, isPublic: false }, { onError: fail });

  const onRemove = (item) =>
    toggleItem.mutate({ collectionId, kind: item.kind, id: item.id, add: false }, { onError: fail });

  const onDelete = () => {
    Alert.alert(t('sv.delQ'), t('sv.delBody', { n: meta?.name }), [
      { text: t('sv.cancel'), style: 'cancel' },
      { text: t('sv.del'), style: 'destructive', onPress: () => del.mutate(collectionId, { onSuccess: () => leave(navigation), onError: fail }) },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('sv.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <View style={styles.headActions}>
          <TouchableOpacity onPress={onShare} hitSlop={8} style={styles.headBtn} disabled={setPublic.isPending} accessibilityRole="button" accessibilityLabel={t('sv.share')}>
            <Icon name="share" size={19} color={meta?.is_public ? colors.accent2 : colors.textHi} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setPinned.mutate({ id: collectionId, pinned: !meta?.is_pinned }, { onError: fail })} hitSlop={8} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t(meta?.is_pinned ? 'sv.unpinCol' : 'sv.pinCol')}>
            <Icon name="bookmark" size={19} color={meta?.is_pinned ? colors.accent : colors.textHi} fill={!!meta?.is_pinned} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setEditOpen(true)} hitSlop={8} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t('sv.rename')}>
            <Icon name="edit" size={19} color={colors.textHi} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onDelete} hitSlop={8} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t('sv.del')}>
            <Icon name="trash" size={19} color={colors.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.titleBlock}>
        <AppText variant="display">{meta?.emoji ? `${meta.emoji} ` : ''}{meta?.name ?? t('sv.collection')}</AppText>
        <View style={styles.metaLine}>
          <AppText variant="meta" color={colors.textLo}>{items.length === 1 ? t('sv.place1') : t('sv.placeN', { n: items.length })}</AppText>
          {meta?.is_public && (
            <TouchableOpacity onPress={onMakePrivate} hitSlop={6} accessibilityRole="button">
              <AppText variant="label" color={colors.accent2}>· {t('sv.shared')} · {t('sv.makePrivate')}</AppText>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel={t('err.loading')} size="large" color={colors.accent} /></View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('sv.empty')}</AppText>
        </View>
      ) : (
        <FlatList
          style={styles.list}
          data={items}
          keyExtractor={(it) => `${it.kind}-${it.id}`}
          key={`grid-${cols}`}
          numColumns={cols}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.listContent, { paddingHorizontal: gutter, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' }]}
          renderItem={({ item }) => <Tile item={item} width={tileW} onOpen={() => onOpen(item)} onRemove={() => onRemove(item)} />}
        />
      )}

      <CollectionFormModal
        visible={editOpen}
        initial={meta}
        submitting={rename.isPending}
        onSubmit={(data) => rename.mutate({ id: collectionId, ...data }, { onSuccess: () => setEditOpen(false), onError: fail })}
        onClose={() => setEditOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  headBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { paddingHorizontal: space.base, paddingBottom: space.sm, gap: 2 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.base },
  centerText: { textAlign: 'center' },
  list: { flex: 1 },
  listContent: { padding: space.base, gap: space.md },
  column: { gap: space.md },
  tile: { aspectRatio: 0.82, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  tileImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  tileFallback: { alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: space.sm, end: space.sm, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, alignItems: 'center', justifyContent: 'center' },
  tileCaption: { position: 'absolute', left: space.md, right: space.md, bottom: space.md },
});
