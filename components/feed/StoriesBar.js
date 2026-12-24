import React from 'react';
import { View, ScrollView, Pressable, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { AppText, colors, space } from '../../lib/theme';
import { imageVariant } from '../../lib/images/variants';

const RING = [colors.mark, colors.mark]; // lime ring = a story you haven't opened

function initialOf(name) {
  return (name || '?').trim().charAt(0).toUpperCase();
}

// A single ringed avatar. `ring` draws the orange unviewed-story gradient; otherwise a
// quiet border. Falls back to an initial bubble when there's no avatar.
function StoryAvatar({ url, name, ring = true, size = 62 }) {
  const inner = size - 6;
  const body = url
    ? <Image source={{ uri: imageVariant(url, 'card') }} style={{ width: inner, height: inner, borderRadius: inner / 2 }} />
    : <View style={[styles.fallback, { width: inner, height: inner, borderRadius: inner / 2 }]}><AppText color={colors.onAccent}>{initialOf(name)}</AppText></View>;
  return ring ? (
    <LinearGradient colors={RING} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={[styles.ringGap, { width: inner + 2, height: inner + 2, borderRadius: (inner + 2) / 2 }]}>{body}</View>
    </LinearGradient>
  ) : (
    <View style={[styles.plainRing, { width: size, height: size, borderRadius: size / 2 }]}>{body}</View>
  );
}

// Horizontal stories row: "Your story" (opens the composer) + people, ringed only when
// they have a story to watch. The parent decides what a tap means:
// a story author plays their stories in the viewer, anyone else opens their profile.
export function StoriesBar({ me, people, onOpenStory, onAddStory }) {
  const { t } = useLocale();
  // Real people only. With nobody yet, the row is just "Your story" — no invented handles.
  const list = people ?? [];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Your story */}
      <Pressable accessibilityRole="button" style={styles.item} onPress={onAddStory} accessibilityLabel={t('feed.addStory')}>
        <View>
          <StoryAvatar url={me?.avatarUrl} name={me?.name} ring={false} />
          <View style={styles.plusBadge}><Icon name="plus" size={13} color={colors.onAccent} /></View>
        </View>
        <AppText variant="caption" color={colors.textLo} numberOfLines={1} style={styles.label}>{t('feed.yourStory')}</AppText>
      </Pressable>

      {list.map((p) => (
        <Pressable accessibilityRole="button"
          key={p.id}
          style={styles.item}
          onPress={() => onOpenStory?.(p)}
          accessibilityLabel={t(p.stories?.length ? 'feed.storyOf' : 'feed.profileOf', { n: p.name || t('ui.traveler') })}
        >
          {/* The ring means "has a story to watch"; people without one get a plain border. */}
          <StoryAvatar url={p.avatarUrl} name={p.name} ring={!!p.stories?.length} />
          <AppText variant="caption" color={colors.textLo} numberOfLines={1} style={styles.label}>{p.name || t('ui.traveler')}</AppText>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, marginBottom: space.md },
  content: { paddingHorizontal: space.base, gap: space.md, alignItems: 'flex-start' },
  item: { alignItems: 'center', width: 68, gap: 5 },
  label: { maxWidth: 66, textAlign: 'center' },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringGap: { backgroundColor: colors.bgBase, alignItems: 'center', justifyContent: 'center' },
  plainRing: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.line },
  fallback: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  plusBadge: { position: 'absolute', bottom: -1, end: -1, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, borderWidth: 2, borderColor: colors.bgBase, alignItems: 'center', justifyContent: 'center' },
  addCircle: { width: 62, height: 62, borderRadius: 31, borderWidth: 1.5, borderColor: colors.accent, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgElevated },
});
