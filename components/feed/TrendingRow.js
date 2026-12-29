import React from 'react';
import { View, ScrollView, Image, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Avatar, timeAgo, VerifiedBadge } from '../social/PostCard';
import { Icon } from '../ui/Icon';
import { PersonLink } from '../common/PersonLink';
import { useLocale } from '../../providers/LocaleProvider';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { imageVariant } from '../../lib/images/variants';

const isVerified = (post) => post.author?.trustTier && post.author.trustTier !== 'standard';

const CARD_W = 264;

function startsIn(iso, t) {
  if (!iso) return t('feed.evUp');
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  if (diff <= 0) return t('feed.evNow');
  const h = Math.floor(diff / 3600);
  if (h < 1) return t('feed.evM', { n: Math.max(1, Math.floor(diff / 60)) });
  if (h < 24) return t('feed.evH', { n: h });
  return t('feed.evD', { n: Math.floor(h / 24) });
}

function handleOf(name, t) {
  return `@${(name || t('feed.someone')).replace(/\s+/g, '')}`;
}

// EVENT — real upcoming event. The button opens its page (there is no in-app joining).
function EventCard({ event, onOpen }) {
  const { t } = useLocale();
  const uri = event.imageUrl;
  return (
    <Pressable style={styles.card} onPress={() => onOpen?.(event)} accessibilityRole="button">
      {uri ? <Image source={{ uri: imageVariant(uri, 'card') }} style={styles.bg} /> : <View style={[styles.bg, styles.bgFallback]} />}
      <View style={styles.tagTL}><AppText variant="caption" color={colors.onAccent}>{t('feed.event')}</AppText></View>
      <LinearGradient colors={['transparent', tint(colors.shade, 0.95)]} style={styles.footScrim}>
        <AppText variant="bodySemi" color="#fff" numberOfLines={1}>{event.title || t('feed.event')}</AppText>
        <AppText variant="caption" color="rgba(255,255,255,0.8)" numberOfLines={1}>{startsIn(event.startTime, t)}</AppText>
        <View style={styles.joinBtn}><AppText variant="label" color={colors.onAccent}>{t('feed.seeEvent')}</AppText></View>
      </LinearGradient>
    </Pressable>
  );
}

// The whole card opens the post, and the author's name opens their profile: two controls side by
// side, never one inside the other. Everything drawn above this one lets the press through.
function OpenPost({ post, onOpen }) {
  const { t } = useLocale();
  return <Pressable style={styles.bg} onPress={() => onOpen?.(post)} accessibilityRole="button" accessibilityLabel={post.body || t('feed.aMoment')} />;
}

// CAROUSEL — a real post with multiple photos. Pagination dots + arrow helper hint the
// gallery; tapping opens the post's place.
function CarouselCard({ post, onOpen }) {
  const { t } = useLocale();
  const uri = post.photoUrls[0];
  const n = post.photoUrls.length;
  return (
    <View style={styles.card}>
      {uri ? <Image source={{ uri: imageVariant(uri, 'card') }} style={styles.bg} /> : <View style={[styles.bg, styles.bgFallback]} />}
      <OpenPost post={post} onOpen={onOpen} />
      <View style={[styles.arrow, styles.through]}><Icon name="forward" size={18} color="#fff" /></View>
      <LinearGradient colors={[tint(colors.shade, 0.55), 'transparent', tint(colors.shade, 0.95)]} style={[styles.fullScrim, styles.around]}>
        <View style={[styles.byline, styles.around]}>
          <PersonLink userId={post.ownerId ?? post.author?.id} name={post.author?.name}><AppText variant="caption" color="rgba(255,255,255,0.85)">{handleOf(post.author?.name, t)}</AppText></PersonLink>
          {isVerified(post) ? <VerifiedBadge size={12} /> : null}
          <AppText variant="caption" color="rgba(255,255,255,0.7)" style={styles.through}>· {timeAgo(post.createdAt, t)}</AppText>
        </View>
        <View style={[styles.grow, styles.through]} />
        <View style={[styles.dots, styles.through]}>
          {Array.from({ length: Math.min(n, 5) }).map((_, i) => (
            <View key={i} style={[styles.dot, i === 0 && styles.dotOn]} />
          ))}
        </View>
        <AppText variant="bodySemi" color="#fff" numberOfLines={2} style={styles.through}>{post.body || t('feed.aMoment')}</AppText>
      </LinearGradient>
    </View>
  );
}

// PHOTO — a standard single-photo post, compact.
function PhotoCard({ post, onOpen }) {
  const { t } = useLocale();
  const uri = post.photoUrls[0];
  return (
    <View style={styles.card}>
      {uri ? <Image source={{ uri: imageVariant(uri, 'card') }} style={styles.bg} /> : <View style={[styles.bg, styles.bgFallback]} />}
      <OpenPost post={post} onOpen={onOpen} />
      <LinearGradient colors={['transparent', tint(colors.shade, 0.95)]} style={[styles.footScrim, styles.around]}>
        <View style={[styles.byline, styles.around]}>
          <Avatar url={post.author?.avatarUrl} name={post.author?.name} size={22} />
          <PersonLink userId={post.ownerId ?? post.author?.id} name={post.author?.name}><AppText variant="caption" color="rgba(255,255,255,0.85)" numberOfLines={1}>{handleOf(post.author?.name, t)}</AppText></PersonLink>
          {isVerified(post) ? <VerifiedBadge size={12} /> : null}
          <AppText variant="caption" color="rgba(255,255,255,0.7)" style={styles.through}>· {timeAgo(post.createdAt, t)}</AppText>
        </View>
        <AppText variant="bodySemi" color="#fff" numberOfLines={1} style={styles.through}>{post.body || t('feed.aMoment')}</AppText>
        <View style={[styles.metaRow, styles.through]}>
          <View style={styles.meta}><Icon name="heart" size={13} color="rgba(255,255,255,0.85)" /><AppText variant="caption" color="rgba(255,255,255,0.85)">{post.helpfulCount ?? 0}</AppText></View>
          <View style={styles.meta}><Icon name="comment" size={13} color="rgba(255,255,255,0.85)" /><AppText variant="caption" color="rgba(255,255,255,0.85)">{post.commentCount ?? 0}</AppText></View>
        </View>
      </LinearGradient>
    </View>
  );
}

// Horizontal "Trending today" row that deliberately mixes card TYPES so the feed never
// feels repetitive: a real event, a multi-photo carousel, then single-photo posts.
export function TrendingRow({ event, carousel, posts = [], onOpenEvent, onOpenPost }) {
  if (!event && !carousel && posts.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {event ? <EventCard event={event} onOpen={onOpenEvent} /> : null}
      {carousel ? <CarouselCard post={carousel} onOpen={onOpenPost} /> : null}
      {posts.map((p) => <PhotoCard key={`${p.source}-${p.id}`} post={p} onOpen={onOpenPost} />)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.base, gap: space.md },
  card: { width: CARD_W, height: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bgElevated2 },
  bg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  bgFallback: { backgroundColor: colors.bgElevated2 },
  tagTL: { position: 'absolute', top: space.sm, start: space.sm, backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  arrow: { position: 'absolute', top: '44%', end: space.sm, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder, alignItems: 'center', justifyContent: 'center' },
  footScrim: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.base, gap: 5 },
  fullScrim: { ...StyleSheet.absoluteFillObject, padding: space.base, justifyContent: 'flex-start' },
  grow: { flex: 1 },
  through: { pointerEvents: 'none' },
  around: { pointerEvents: 'box-none' },
  joinBtn: { alignSelf: 'flex-start', marginTop: 4, backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: 16 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaRow: { flexDirection: 'row', gap: space.md, marginTop: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dots: { flexDirection: 'row', gap: 5, marginBottom: space.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.45)' },
  dotOn: { backgroundColor: '#fff', width: 16 },
});
