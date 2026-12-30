import React from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORY_COLORS } from '../lib/categories';
import { useCollectionItems, useCollectionBySlug } from '../lib/collections/hooks';
import { AppText, colors, space, radius, useLayout, columnsFor, CONTENT_MAX } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Scrim } from '../components/ui/Scrim';
import { CoverImage } from '../components/ui/CoverImage';
import { useLocale } from '../providers/LocaleProvider';

// Read-only view of someone's SHARED collection (RLS lets non-owners read public
// collections + their items). No edit affordances — that's the difference from the
// owner's CollectionDetailScreen. Reached in-app with a `collection` object, or via
// an inbound deep link (fourty4://c/<slug>) that carries just a `slug` to resolve.
export default function PublicCollectionScreen({ route, navigation }) {
  const { t, isRTL } = useLocale();
  // Same grid as Saved: two columns on a phone, ~230 px tiles on a desktop.
  const { isDesktop, contentW, gutter } = useLayout();
  const measure = Math.min(contentW - gutter * 2, CONTENT_MAX);
  const cols = isDesktop ? columnsFor(measure, 230, space.md, 6) : 2;
  const tileW = Math.floor((measure - space.md * (cols - 1)) / cols);
  const passed = route.params?.collection;
  const slug = route.params?.slug;
  const { data: bySlug, isLoading: slugLoading } = useCollectionBySlug(passed ? null : slug);
  const c = passed ?? bySlug;
  const { data: items = [], isLoading: itemsLoading } = useCollectionItems(c?.id);
  const isLoading = slugLoading || (!!c && itemsLoading);

  // Deep-linked to a slug that resolved to nothing (private/deleted).
  if (slug && !passed && !slugLoading && !c) {
    return (
      <SafeAreaView style={[styles.container, styles.center]} edges={['top', 'left', 'right']}>
        <AppText variant="title">{t('sv.unavT')}</AppText>
        <AppText variant="body" color={colors.textLo} style={{ textAlign: 'center' }}>{t('sv.unav')}</AppText>
        <TouchableOpacity accessibilityRole="button" onPress={() => leave(navigation)}><AppText variant="label" color={colors.accent2}>{t('sv.goBack')}</AppText></TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('sv.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading" numberOfLines={1} style={styles.title}>{c?.emoji ? `${c.emoji} ` : ''}{c?.name ?? t('sv.collection')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator accessibilityLabel={t('err.loading')} size="large" color={colors.accent} /></View>
      ) : items.length === 0 ? (
        <View style={styles.center}><AppText variant="body" color={colors.textLo}>{t('sv.pubEmpty')}</AppText></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => `${it.kind}-${it.id}`}
          key={`grid-${cols}`}
          numColumns={cols}
          columnWrapperStyle={styles.column}
          contentContainerStyle={[styles.list, { paddingHorizontal: gutter, width: '100%', maxWidth: CONTENT_MAX + gutter * 2, alignSelf: 'center' }]}
          renderItem={({ item }) => {
            const catColor = CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS.other;
            return (
              <Pressable style={[styles.tile, { width: tileW }]} onPress={() => navigation.navigate('ListingDetail', { item })} accessibilityRole="link" accessibilityLabel={item.title}>
                {item.imageUrl
                  ? <CoverImage uri={item.imageUrl} style={styles.tileImage} fallbackColor={catColor} label={t(`now.c_${item.category ?? 'other'}`)} />
                  : <View style={[styles.tileImage, styles.tileFallback, { backgroundColor: catColor }]}><AppText variant="label" color="#FFFFFF">{t(`now.c_${item.category ?? 'other'}`)}</AppText></View>}
                <Scrim style={{ top: '40%' }} />
                <View style={styles.tileCaption}><AppText variant="bodySemi" numberOfLines={2}>{item.title}</AppText></View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs, gap: space.sm },
  title: { flex: 1, textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.base, paddingHorizontal: space.xl },
  list: { padding: space.base, gap: space.md },
  column: { gap: space.md },
  tile: { aspectRatio: 0.82, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  tileImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  tileFallback: { alignItems: 'center', justifyContent: 'center' },
  tileCaption: { position: 'absolute', left: space.md, right: space.md, bottom: space.md },
});
