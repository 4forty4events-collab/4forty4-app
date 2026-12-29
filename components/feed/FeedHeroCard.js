import React from 'react';
import { View, Image, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CATEGORY_COLORS } from '../../lib/categories';
import { Avatar, timeAgo, VerifiedBadge, ExperiencePill } from '../social/PostCard';
import { experienceBadge, placeLabel } from '../../lib/social/experiences';
import { Icon } from '../ui/Icon';
import { FollowToggle } from '../social/FollowToggle';
import { PersonLink } from '../common/PersonLink';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { imageVariant } from '../../lib/images/variants';
import { useLocale } from '../../providers/LocaleProvider';

// Tags cycle through a small palette so the row reads colourful (like the design), not a
// wall of grey chips.
const TAG_COLORS = [colors.textLo, colors.accent2, colors.success, colors.accent];

// Derive a couple of hashtag-style tags: the place category + any #tags in the body.
function tagsFor(post, t) {
  const out = [];
  if (post.place?.category) out.push(t(`now.c_${post.place.category}`));
  const hash = (post.body || '').match(/#([\p{L}\p{N}_]+)/gu);
  if (hash) hash.slice(0, 3).forEach((h) => out.push(h.replace('#', '')));
  return out.slice(0, 4);
}

// The immersive "Recommended for you" hero: a full-bleed photo post with author, an
// overlaid location + caption over a dark scrim, engagement metrics, and a Save action.
// Reads straight from the real post shape (see fetchMomentPosts). Presentation only.
export function FeedHeroCard({ post, liked, saved, onToggleLike, onToggleSave, onShare, onOpenPlace, onOpenComments }) {
  const { t: tr } = useLocale();
  if (!post) return null;
  const { author, place, body, photoUrls = [] } = post;
  const authorId = post.ownerId ?? author?.id ?? null;
  const uri = photoUrls[0];
  const accent = place?.category ? (CATEGORY_COLORS[place.category] ?? CATEGORY_COLORS.other) : colors.accent;
  const verified = author?.trustTier && author.trustTier !== 'standard';
  const likeCount = (post.helpfulCount ?? 0) + (liked ? 1 : 0);
  const tags = tagsFor(post, tr);
  const badge = experienceBadge(post);
  const where = placeLabel(post) ?? place?.name ?? null;

  return (
    <View style={styles.wrap}>
      {/* The card opens the place; the author and Follow are controls of their own beside it, never inside it. */}
      <View style={styles.card}>
        {uri ? <Image source={{ uri: imageVariant(uri, 'hero') }} style={styles.bg} resizeMode="cover" /> : <View style={[styles.bg, { backgroundColor: accent }]} />}
        {place?.id ? <Pressable style={styles.bg} onPress={() => onOpenPlace?.(place)} accessibilityRole="button" accessibilityLabel={where ?? body} /> : null}

        {/* Author, top */}
        <View style={[styles.top, { pointerEvents: 'box-none' }]}>
          <PersonLink userId={authorId} name={author?.name} style={styles.who}>
          <Avatar url={author?.avatarUrl} name={author?.name} size={34} />
          <View style={styles.topText}>
            <View style={styles.nameRow}>
              <AppText variant="label" color="#fff" numberOfLines={1}>@{(author?.name || tr('feed.someone')).replace(/\s+/g, '')}</AppText>
              {verified ? <VerifiedBadge /> : null}
            </View>
            <AppText variant="caption" color="rgba(255,255,255,0.8)">{timeAgo(post.createdAt, tr)}</AppText>
          </View>
          </PersonLink>
          <FollowToggle quiet userId={authorId} />
          <ExperiencePill badge={badge} />
        </View>

        {/* Caption scrim, bottom */}
        <LinearGradient colors={[tint(colors.shade, 0), tint(colors.shade, 0.35), tint(colors.shade, 0.94)]} style={[styles.scrim, { pointerEvents: 'none' }]}>
          {where ? (
            <View style={styles.locRow}>
              <Icon name="pin" size={13} color={colors.mark} fill />
              <AppText variant="caption" color="rgba(255,255,255,0.9)" numberOfLines={1}>
                {badge?.verified ? tr('feed.verifiedAt', { p: where }) : [where, place?.city].filter(Boolean).join(', ')}
              </AppText>
            </View>
          ) : null}
          {body ? <AppText variant="heading" color="#fff" numberOfLines={2} style={styles.title}>{body}</AppText> : null}
          {place?.category ? <AppText variant="label" color="rgba(255,255,255,0.75)" numberOfLines={1}>{tr(`now.c_${place.category}`)}</AppText> : null}
        </LinearGradient>
      </View>

      {/* Engagement */}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => onToggleLike?.(post, !liked)} hitSlop={6} aria-pressed={!!liked} accessibilityLabel={tr(liked ? 'feed.unlike' : 'feed.like')}>
          <Icon name="heart" size={20} fill={liked} color={liked ? colors.danger : colors.textLo} />
          <AppText variant="meta" color={colors.textLo}>{likeCount}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => onOpenComments?.(post)} hitSlop={6} accessibilityLabel={tr('feed.comments')}>
          <Icon name="comment" size={19} color={colors.textLo} />
          <AppText variant="meta" color={colors.textLo}>{post.commentCount ?? 0}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => onShare?.(post)} hitSlop={6} accessibilityLabel={tr('feed.share')}>
          <Icon name="share" size={18} color={colors.textLo} />
        </Pressable>
        <View style={styles.spacer} />
        {/* Save keeps a PLACE; a post with no place has nothing to save. */}
        {place?.id ? <Pressable accessibilityRole="button" style={styles.saveBtn} onPress={() => onToggleSave?.(place, !saved)} hitSlop={6} accessibilityState={{ selected: !!saved }} aria-pressed={!!saved} accessibilityLabel={saved ? tr('ui.saved') : tr('ui.save')}>
          <Icon name="bookmark" size={15} fill={saved} color={saved ? colors.accent : colors.textHi} />
          <AppText variant="label" color={saved ? colors.accent : colors.textHi}>{saved ? tr('ui.saved') : tr('ui.save')}</AppText>
        </Pressable> : null}
      </View>

      {/* Tags */}
      {tags.length ? (
        <View style={styles.tags}>
          {tags.map((t, i) => {
            const c = TAG_COLORS[i % TAG_COLORS.length];
            return <View key={`${t}-${i}`} style={[styles.tag, { borderColor: c }]}><AppText variant="caption" color={c}>{t}</AppText></View>;
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: space.lg },
  card: { marginHorizontal: space.base, height: 260, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.bgElevated2 },
  bg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  top: { position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  who: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  topText: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.base, paddingTop: space.xl, paddingBottom: space.base, gap: 4 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { fontSize: 21, lineHeight: 26 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.base, marginTop: space.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 32, minHeight: 32 },
  spacer: { flex: 1 },
  saveBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: 14 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, marginTop: space.md },
  tag: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: colors.bgElevated },
});
