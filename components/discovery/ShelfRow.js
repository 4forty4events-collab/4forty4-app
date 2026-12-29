import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, Pressable, View } from 'react-native';
import { ExperienceCard } from './ExperienceCard';
import { useReducedMotion, colors, space, useLayout } from '../../lib/theme';
import { LtrBox, RtlCell, useShelfRtl } from '../ui/Direction';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';

// A row of places you swipe. Nothing moves by itself, and the next card is cut by the screen
// edge, which is what says "there is more". `poster` gives taller photos; `new` marks places
// added to the catalogue recently.
const GAP = 16;
const LEAD = space.base;            // content inset so a resting card lines up with app margins
const VARIANTS = {
  default: { width: 230, render: (item, onPress, w) => <ExperienceCard item={item} width={w} imageHeight={Math.round(w * 0.72)} onPress={onPress} /> },
  poster: { width: 176, render: (item, onPress, w) => <ExperienceCard item={item} width={w} imageHeight={Math.round(w * 1.25)} onPress={onPress} /> },
  new: { width: 190, render: (item, onPress, w) => <ExperienceCard item={item} width={w} imageHeight={Math.round(w * 0.8)} onPress={onPress} /> },
};
// Desktop: bigger cards (the screen can afford them) and the page gutter as the lead.
const DESKTOP_W = { default: 300, poster: 230, new: 250 };

export function ShelfRow({ data, onPressItem, variant = 'default', inset }) {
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
  const lead = inset ? 0 : isDesktop ? gutter : LEAD;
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

  const renderItem = ({ item }) => {
    return (
      <View style={[{ width: CARD_W }, rtl ? { marginLeft: GAP } : { marginRight: GAP }]}>
        <RtlCell>{spec.render(item, () => onPressItem?.(item), CARD_W)}</RtlCell>
      </View>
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
    position: 'absolute', top: '30%', width: 44, height: 44, borderRadius: 3, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.lineStrong,
  },
  pageBtnHover: { backgroundColor: colors.bgElevated2 },
  stage: { position: 'relative', paddingVertical: space.sm },
});
