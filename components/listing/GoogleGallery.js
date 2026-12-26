// The hero for a venue with no photo of its own: Google Maps photos, one at a time.
// Only the first photo is asked for when the page opens; each further photo is asked for
// only when the person moves to it (each is a billed request, so none is fetched ahead).
// Every photo shows its photographer's credit and a Google Maps link. If Google has no
// photo, or the route is off or over its limit, `fallback` is shown instead.
import React, { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { Icon } from '../ui/Icon';
import { CoverImage } from '../ui/CoverImage';
import { GoogleCredit } from '../ui/VenuePhoto';
import { googlePhoto, googlePhotosStopped } from '../../lib/images/googlePhoto';
import { LtrBox } from '../ui/Direction';

export function GoogleGallery({ venueId, ratio = 4 / 3, maxHeight, color, label, fallback }) {
  const { t } = useLocale();
  const [at, setAt] = useState(0);
  const [photos, setPhotos] = useState({}); // index -> result
  const [first, setFirst] = useState(googlePhotosStopped() ? 'none' : 'loading');

  useEffect(() => {
    if (!venueId || first === 'none') return undefined;
    let live = true;
    googlePhoto(venueId, at, 'gallery').then((r) => {
      if (!live) return;
      if (r) setPhotos((p) => ({ ...p, [at]: r }));
      if (at === 0) setFirst(r ? 'ok' : 'none');
    });
    return () => { live = false; };
  }, [venueId, at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (first === 'none') return fallback ?? null;
  const count = photos[0]?.count ?? 1;
  const cur = photos[at];
  const go = (d) => setAt((a) => Math.min(Math.max(a + d, 0), count - 1));

  return (
    <View style={[styles.frame, { aspectRatio: ratio, maxHeight }]}>
      <CoverImage uri={cur?.url ?? null} style={StyleSheet.absoluteFill} fallbackColor={first === 'loading' || !cur ? colors.bgElevated2 : color} label={first === 'loading' ? null : label} variant="hero" spinner />
      {cur ? <GoogleCredit result={cur} /> : null}
      {count > 1 ? (
        <LtrBox style={styles.nav}>
          <Pressable onPress={() => go(-1)} disabled={at === 0} accessibilityRole="button" accessibilityLabel={t('ui.prevPhoto')} style={[styles.btn, at === 0 && styles.off]}>
            <Icon name="back" size={18} color="#FFFFFF" />
          </Pressable>
          <AppText variant="caption" color="#FFFFFF" style={styles.count} accessibilityLiveRegion="polite">{`${at + 1} / ${count}`}</AppText>
          <Pressable onPress={() => go(1)} disabled={at >= count - 1} accessibilityRole="button" accessibilityLabel={t('ui.nextPhoto')} style={[styles.btn, at >= count - 1 && styles.off]}>
            <Icon name="forward" size={18} color="#FFFFFF" />
          </Pressable>
        </LtrBox>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', overflow: 'hidden', backgroundColor: colors.bgElevated2 },
  nav: { position: 'absolute', top: '45%', left: 8, right: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  btn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  off: { opacity: 0.35 },
  count: { backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
});
