// The photo hero on a place/event page, plus a full-screen viewer.
//
// - Phone: swipe between photos (paged scroll; CSS scroll-snap on the web).
// - Desktop: previous/next buttons and the arrow keys, because a mouse can't swipe a
//   horizontal web ScrollView, so without them photos 2..n were unreachable.
// - Any photo opens the full-screen viewer (whole photo, never cropped; Esc / arrows).
// - A counter ("2 / 5") says where you are; it is announced to screen readers.
// Photos come straight from the listing. Nothing is added or invented.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, Modal, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { AppText, colors, radius, useLayout, tint } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { CoverImage } from '../ui/CoverImage';
import { useLocale } from '../../providers/LocaleProvider';
import { LtrBox } from '../ui/Direction';

function useArrowKeys(active, onPrev, onNext, onEscape) {
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
      if (e.key === 'ArrowLeft') { onPrev(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { onNext(); e.preventDefault(); }
      else if (e.key === 'Escape' && onEscape) { onEscape(); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onPrev, onNext, onEscape]);
}

// A horizontally paged strip that can also be driven programmatically.
function Pager({ photos, width, page, onPage, renderPhoto, pagerRef }) {
  return (
    <LtrBox><ScrollView
      ref={pagerRef}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={(e) => {
        const p = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
        if (p !== page && p >= 0 && p < photos.length) onPage(p);
      }}
    >
      {photos.map((uri, i) => (
        <View key={`${uri}-${i}`} style={{ width }}>{renderPhoto(uri, i)}</View>
      ))}
    </ScrollView></LtrBox>
  );
}

function NavButton({ dir, onPress, disabled, style, label }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ hovered }) => [styles.navBtn, style, hovered && styles.navBtnHover, disabled && styles.navBtnOff]}
    >
      <Icon name={dir === 'prev' ? 'chevronLeft' : 'chevronRight'} size={22} color={colors.onPhoto} />
    </Pressable>
  );
}

function Counter({ page, total, style }) {
  if (total < 2) return null;
  return (
    <View style={[styles.counter, style]} pointerEvents="none" aria-live="polite">
      <AppText variant="caption" color={colors.onPhoto}>{`${page + 1} / ${total}`}</AppText>
    </View>
  );
}

function Viewer({ photos, start, onClose, color, title }) {
  const { t } = useLocale();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(start);
  const ref = useRef(null);
  const go = useCallback((p) => {
    const n = Math.max(0, Math.min(photos.length - 1, p));
    setPage(n);
    ref.current?.scrollTo({ x: n * width, animated: true });
  }, [photos.length, width]);
  // Land on the photo that was tapped.
  useEffect(() => {
    const id = setTimeout(() => ref.current?.scrollTo({ x: start * width, animated: false }), 0);
    return () => clearTimeout(id);
  }, [start, width]);
  useArrowKeys(true, () => go(page - 1), () => go(page + 1), onClose);

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer} accessibilityViewIsModal aria-label={title ? t('place.photosOf', { title }) : t('place.photos')}>
        <Pager
          pagerRef={ref}
          photos={photos}
          width={width}
          page={page}
          onPage={setPage}
          renderPhoto={(uri) => (
            <CoverImage uri={uri} variant="w1600"
                spinner resizeMode="contain" fallbackColor={color} style={{ width, height }} />
          )}
        />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('place.closePhotos')} style={[styles.navBtn, styles.close]} hitSlop={8}>
          <Icon name="close" size={22} color={colors.onPhoto} />
        </Pressable>
        <Counter page={page} total={photos.length} style={styles.viewerCounter} />
        {photos.length > 1 ? (
          <>
            <NavButton dir="prev" label={t('place.prevPhoto')} onPress={() => go(page - 1)} disabled={page === 0} style={[styles.side, { left: 16 }]} />
            <NavButton dir="next" label={t('place.nextPhoto')} onPress={() => go(page + 1)} disabled={page === photos.length - 1} style={[styles.side, { right: 16 }]} />
          </>
        ) : null}
      </View>
    </Modal>
  );
}

// photos: listing image URLs (first = hero). ratio: the hero's natural aspect ratio.
export function HeroGallery({ photos, ratio, maxHeight, color, label, title }) {
  const { t } = useLocale();
  const { contentW: width, isDesktop } = useLayout();
  const [page, setPage] = useState(0);
  const [viewerAt, setViewerAt] = useState(null);
  const ref = useRef(null);
  const many = photos.length > 1;

  const go = useCallback((p) => {
    const n = Math.max(0, Math.min(photos.length - 1, p));
    setPage(n);
    ref.current?.scrollTo({ x: n * width, animated: true });
  }, [photos.length, width]);
  useArrowKeys(many && isDesktop && viewerAt === null, () => go(page - 1), () => go(page + 1), null);

  const open = (i) => setViewerAt(i);
  const photoLabel = (i) => `${t('place.openPhoto', { i: i + 1, n: photos.length })}${title ? ` · ${title}` : ''}`;

  return (
    <View>
      {many ? (
        <Pager
          pagerRef={ref}
          photos={photos}
          width={width}
          page={page}
          onPage={setPage}
          renderPhoto={(uri, i) => (
            <Pressable onPress={() => open(i)} accessibilityRole="button" accessibilityLabel={photoLabel(i)}>
              <CoverImage
                uri={uri}
                style={{ width, aspectRatio: ratio, maxHeight }}
                variant="w1600"
                spinner
                fallbackColor={color}
                label={i === 0 ? label : null}
              />
            </Pressable>
          )}
        />
      ) : (
        <Pressable onPress={() => open(0)} accessibilityRole="button" accessibilityLabel={photoLabel(0)}>
          <CoverImage
            uri={photos[0]}
            style={{ width: '100%', aspectRatio: ratio, maxHeight }}
            resizeMode="contain"
            variant="w1600"
                spinner
            fallbackColor={color}
            label={label}
          />
        </Pressable>
      )}

      {many ? (
        <>
          <View style={styles.dotsRow} pointerEvents="none">
            {photos.slice(0, 10).map((_, i) => (
              <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
            ))}
          </View>
          <Counter page={page} total={photos.length} style={styles.heroCounter} />
          {isDesktop ? (
            <>
              <NavButton dir="prev" label={t('place.prevPhoto')} onPress={() => go(page - 1)} disabled={page === 0} style={[styles.side, { left: 16 }]} />
              <NavButton dir="next" label={t('place.nextPhoto')} onPress={() => go(page + 1)} disabled={page === photos.length - 1} style={[styles.side, { right: 16 }]} />
            </>
          ) : null}
        </>
      ) : null}

      {viewerAt !== null ? (
        <Viewer photos={photos} start={viewerAt} color={color} title={title} onClose={() => setViewerAt(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dotsRow: { position: 'absolute', bottom: 16, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' },
  dotActive: { backgroundColor: '#fff', width: 7, height: 7, borderRadius: 3.5 },
  navBtn: {
    width: 44, height: 44, borderRadius: radius.pill, backgroundColor: tint(colors.shade, 0.62),
    borderWidth: 1, borderColor: colors.glassBorder, alignItems: 'center', justifyContent: 'center',
  },
  navBtnHover: { backgroundColor: tint(colors.shade, 0.85) },
  navBtnOff: { opacity: 0.35 },
  side: { position: 'absolute', top: '50%', marginTop: -22 },
  counter: { position: 'absolute', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: tint(colors.shade, 0.62) },
  heroCounter: { right: 16, bottom: 56 },
  viewer: { flex: 1, backgroundColor: '#05080F' },
  close: { position: 'absolute', top: 16, right: 16 },
  viewerCounter: { top: 24, left: 16 },
});
