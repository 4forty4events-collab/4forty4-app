// A venue's card photo, chosen by source. The venue's own photo (its website, an openly
// licensed Commons photo, a photo Purday holds) always wins and is shown by CoverImage as
// before. Only a venue with NO photo of its own asks for a Google Maps photo, and only once
// its frame is on screen (web: IntersectionObserver; native lists already mount lazily). That
// photo always carries its photographer's credit and "Google Maps", as Google requires
// wherever its photos appear. If the Google route is switched off or over its limit, the
// card keeps the honest category fallback: nothing pretends to be a photo.
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Platform, Linking, Pressable } from 'react-native';
import { CoverImage } from './CoverImage';
import { AppText } from '../../lib/theme';
import { googlePhoto, googlePhotoKnown, googlePhotosStopped, googleCreditText } from '../../lib/images/googlePhoto';

function useOnScreen(ref, enabled) {
  const [seen, setSeen] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (!enabled || seen) return undefined;
    const node = ref.current;
    if (typeof IntersectionObserver === 'undefined' || !(typeof Element !== 'undefined' && node instanceof Element)) { setSeen(true); return undefined; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(node);
    return () => io.disconnect();
  }, [enabled, seen, ref]);
  return seen;
}

// Small credit line laid on the photo. Tapping it opens the place on Google Maps.
export function GoogleCredit({ result, compact = false }) {
  if (!result) return null;
  const open = () => { if (result.mapsUrl) Linking.openURL(result.mapsUrl); };
  return (
    <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={googleCreditText(result)} style={[styles.credit, compact && styles.creditCompact]}>
      <AppText variant="caption" color="#FFFFFF" numberOfLines={1} style={compact ? styles.creditTextCompact : null}>{googleCreditText(result)}</AppText>
    </Pressable>
  );
}

// item: a FeedItem ({ id, kind, imageUrl, imageUrls }). Other props pass to CoverImage.
export function VenuePhoto({ item, style, fallbackColor, label, variant = 'card', credit = true }) {
  const own = item?.imageUrl || item?.imageUrls?.[0] || null;
  const wantsGoogle = !own && item?.kind === 'venue' && !!item?.id && !googlePhotosStopped();
  const ref = useRef(null);
  const onScreen = useOnScreen(ref, wantsGoogle);
  const [g, setG] = useState(null);

  useEffect(() => {
    if (!wantsGoogle || !onScreen) return undefined;
    let live = true;
    const known = googlePhotoKnown(item.id);
    (known ?? googlePhoto(item.id)).then((r) => { if (live) setG(r); });
    return () => { live = false; };
  }, [wantsGoogle, onScreen, item?.id]);

  if (own) return <CoverImage uri={own} style={style} fallbackColor={fallbackColor} label={label} variant={variant} />;
  return (
    <View ref={ref} style={[style, styles.wrap]}>
      <CoverImage uri={g?.url ?? null} style={StyleSheet.absoluteFill} fallbackColor={fallbackColor} label={label} variant={variant} />
      {g && credit ? <GoogleCredit result={g} compact /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  credit: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.45)' },
  creditCompact: { paddingVertical: 2, paddingHorizontal: 6 },
  creditTextCompact: { fontSize: 10, lineHeight: 13 },
});
