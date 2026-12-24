// "On Instagram": a few of the business's own posts, shown through Instagram's official embed
// (the post stays the owner's, credited and linked; nothing is copied). Read from 'igpost:<code>'
// provenance rows, each recording the account and the post's permalink. Native shows links.
import React, { useEffect, useState } from 'react';
import { View, ScrollView, Platform, Pressable, StyleSheet, Linking } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';

export function shortcodeOf(field) {
  const m = String(field ?? '').match(/^igpost:([A-Za-z0-9_-]{5,20})$/);
  return m ? m[1] : null;
}

export function InstagramPosts({ venueId, handle, variant = 'section', fallback = null }) {
  const { t } = useLocale();
  const [posts, setPosts] = useState([]);
  useEffect(() => {
    let active = true;
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('field, source_ref, credit').eq('venue_id', venueId).like('field', 'igpost:%').order('created_at', { ascending: true }).limit(8)
      .then(({ data }) => { if (active) setPosts((data ?? []).map((r) => ({ code: shortcodeOf(r.field), url: String(r.source_ref ?? '').split(' ')[0], credit: r.credit })).filter((p) => p.code)); });
    return () => { active = false; };
  }, [venueId]);
  if (!posts.length) return fallback;
  const who = handle ?? posts[0].credit;
  const hero = variant === 'hero';
  const coarse = isCoarsePointer();
  return (
    <View style={hero ? styles.hero : styles.section}>
      {!hero ? <AppText variant="heading" style={styles.heading}>{t('place.onInstagram')}</AppText> : null}
      {who ? <AppText variant="caption" color={colors.textLo} style={[styles.credit, hero && { paddingHorizontal: 16 }]}>{t('place.onInstagramCredit', { handle: who })}</AppText> : null}
      {Platform.OS === 'web' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={[styles.row, hero && styles.heroRow]}>
          {posts.map((p) => {
            const href = p.url || `https://www.instagram.com/p/${p.code}/`;
            const frame = React.createElement('iframe', {
              src: `${/\/reel\//.test(p.url) ? `https://www.instagram.com/reel/${p.code}` : `https://www.instagram.com/p/${p.code}`}/embed/`,
              title: t('place.instagramPost', { handle: who ?? '' }),
              loading: 'lazy',
              // On a touch screen a swipe that starts inside a cross-origin iframe belongs to the
              // iframe, so the page under it would not scroll (iOS Safari especially). There the
              // embed is shown, not touched: the tile above it opens the post on Instagram.
              style: { width: 328, height: 470, border: 0, borderRadius: 12, background: '#fff', flexShrink: 0, pointerEvents: coarse ? 'none' : 'auto' },
              scrolling: 'no',
              allowtransparency: 'true',
              tabIndex: coarse ? -1 : 0,
            });
            if (!coarse) return <View key={p.code}>{frame}</View>;
            return (
              <Pressable key={p.code} onPress={() => Linking.openURL(href)} accessibilityRole="link" accessibilityLabel={t('place.instagramPost', { handle: who ?? '' })} style={styles.touchTile}>
                {frame}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.links}>
          {posts.map((p) => (
            <Pressable key={p.code} accessibilityRole="link" onPress={() => Linking.openURL(p.url || `https://www.instagram.com/p/${p.code}/`)} style={styles.link}>
              <AppText variant="bodySemi" color={colors.accent}>{t('place.instagramPost', { handle: who ?? '' })}</AppText>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// A phone or tablet (finger, not mouse): web only; native shows links instead of embeds.
function isCoarsePointer() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(hover: none)').matches;
}

const styles = StyleSheet.create({
  section: { marginTop: space.lg ?? 24 },
  hero: { paddingTop: 64, paddingBottom: 8, backgroundColor: colors.bgElevated },
  heroRow: { paddingHorizontal: 16 },
  heading: { marginBottom: 4 },
  credit: { marginBottom: space.md ?? 12 },
  row: { gap: space.md ?? 12, paddingBottom: 8 },
  links: { gap: 8 },
  link: { paddingVertical: 6 },
  touchTile: { borderRadius: 12, overflow: 'hidden' },
});
