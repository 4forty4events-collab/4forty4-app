import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ExperienceCard } from './ExperienceCard';
import { PosterCard } from './PosterCard';
import { useReducedMotion, colors, space, useLayout } from '../../lib/theme';
import { LtrBox, RtlCell, useShelfRtl } from '../ui/Direction';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';

// A static, Netflix-style horizontal row: manual swipe only, native momentum + snap, and a
// subtle scroll-linked scale so the leading card sits a hair larger than its neighbours
// (premium "focus" feel, not a moving belt). NO auto-scroll — motion on Discover is reserved
// for the Featured hero. Cards are fully interactive; the scale runs on the native driver so
// scrolling stays at 60fps, and it's disabled entirely under reduce-motion. Edges keep the
// soft alpha dissolve so cards melt in/out rather than hard-clipping.
//
// `variant` swaps the card treatment (and its width) without changing any of the row
// mechanics: `default` standard cards, `poster` tall Trending posters, `new` cards with a
// NEW badge. STEP (snap + layout stride) derives from the variant's width.
const GAP = 12;
const LEAD = space.base;            // content inset so a resting card lines up with app margins
const EDGE_FADE = 40;
const FADE_SOLID = colors.bgBase;
const FADE_MID = 'rgba(11,18,32,0.5)';
const FADE_CLEAR = 'rgba(11,18,32,0)';
const FADE_STOPS = [0, 0.5, 1];

const VARIANTS = {
  default: { width: 230, render: (item, onPress, w) => <ExperienceCard item={item} width={w} imageHeight={w > 260 ? 170 : undefined} onPress={onPress} /> },
  poster: { width: 158, render: (item, onPress, w) => <PosterCard item={item} width={w} onPress={onPress} /> },
  new: { width: 190, render: (item, onPress, w) => <ExperienceCard item={item} width={w} imageHeight={w > 220 ? 150 : undefined} onPress={onPress} badge="NEW" /> },
};
// Desktop: bigger cards (the screen can afford them) and the page gutter as the lead.
const DESKTOP_W = { default: 300, poster: 210, new: 250 };

export function ShelfRow({ data, onPressItem, variant = 'default' }) {
  const reduced = useReducedMotion();
  const { isDesktop, gutter, contentW } = useLayout();
  const scrollX = useRef(new Animated.Value(0)).current;
  const rtl = useShelfRtl();
  const { t } = useLocale();
  const listRef = useRef(null);
  const offset = useRef(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  if (!data?.length) return null;

  const spec = VARIANTS[variant] ?? VARIANTS.default;
  const CARD_W = isDesktop ? (DESKTOP_W[variant] ?? DESKTOP_W.default) : spec.width;
  const lead = isDesktop ? gutter : LEAD;
  const STEP = CARD_W + GAP;

  const onScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { x: scrollX } } }],
    {
      useNativeDriver: true,
      listener: isDesktop ? (e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        offset.current = contentOffset.x;
        setAtStart(contentOffset.x < 8);
        setAtEnd(contentOffset.x + layoutMeasurement.width >= contentSize.width - 8);
      } : undefined,
    },
  );
  // Desktop paging: one viewport of whole cards per click.
  const page = (dir) => {
    const perPage = Math.max(1, Math.floor((contentW - lead * 2) / STEP));
    const next = Math.max(0, Math.round(offset.current / STEP) + dir * perPage) * STEP;
    listRef.current?.scrollToOffset({ offset: next, animated: !reduced });
  };

  const renderItem = ({ item, index }) => {
    // Card `index` settles at scrollX = index*STEP (its left at the app margin); it reads full
    // size there and eases to 0.97 as it drifts half a slot away. Subtle, native-driven.
    const scale = reduced
      ? 1
      : scrollX.interpolate({
          inputRange: [(index - 1) * STEP, index * STEP, (index + 1) * STEP],
          outputRange: [0.97, 1, 0.97],
          extrapolate: 'clamp',
        });
    return (
      <Animated.View style={[{ width: CARD_W }, rtl ? { marginLeft: GAP } : { marginRight: GAP }, { transform: [{ scale }] }]}>
        <RtlCell>{spec.render(item, () => onPressItem?.(item), CARD_W)}</RtlCell>
      </Animated.View>
    );
  };

  return (
    <LtrBox style={styles.stage}>
      <Animated.FlatList
        ref={listRef}
        data={data}
        inverted={rtl}
        keyExtractor={(it, i) => `${it.kind}-${it.id}-${i}`}
        renderItem={renderItem}
        getItemLayout={(_, index) => ({ length: STEP, offset: STEP * index, index })}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="normal"
        snapToInterval={STEP}
        snapToAlignment="start"
        contentContainerStyle={{ paddingHorizontal: lead }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[FADE_SOLID, FADE_MID, FADE_CLEAR]}
        locations={FADE_STOPS}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.fade, styles.fadeLeft]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[FADE_CLEAR, FADE_MID, FADE_SOLID]}
        locations={FADE_STOPS}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.fade, styles.fadeRight]}
      />
      {isDesktop && data.length > 2 ? (
        <>
          <PageButton side={rtl ? 1 : -1} label={t('ui.prev')} disabled={atStart} onPress={() => page(-1)} />
          <PageButton side={rtl ? -1 : 1} label={t('ui.next')} disabled={atEnd} onPress={() => page(1)} />
        </>
      ) : null}
    </LtrBox>
  );
}

function PageButton({ side, label, disabled, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      style={({ hovered }) => [styles.pageBtn, side < 0 ? { left: 8 } : { right: 8 }, disabled && { opacity: 0 }, hovered && styles.pageBtnHover]}
    >
      <Icon name={side < 0 ? 'chevronLeft' : 'chevronRight'} size={20} color={colors.textHi} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pageBtn: {
    position: 'absolute', top: '40%', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(19,28,46,0.92)', borderWidth: 1, borderColor: colors.glassBorder,
  },
  pageBtnHover: { backgroundColor: colors.bgElevated2 },
  stage: { position: 'relative', paddingVertical: space.sm },
  content: { paddingHorizontal: LEAD },
  fade: { position: 'absolute', top: 0, bottom: 0, width: EDGE_FADE },
  fadeLeft: { left: 0 },
  fadeRight: { right: 0 },
});
