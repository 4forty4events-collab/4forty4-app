// A cover photo that degrades honestly. It tries the optimised copy first (when one
// exists for this photo), then the original. While a photo loads, its frame is a calm
// dark surface (with a spinner where asked), not a block of colour. If every source
// fails (offline, a dead link, a storage outage), or there is no photo, the frame shows
// the place's category colour and name. Nothing pretends to be a photo.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Image, ActivityIndicator, StyleSheet } from 'react-native';
import { AppText, colors } from '../../lib/theme';
import { imageSources } from '../../lib/images/variants';

// variant: 'w800' for cards/thumbnails (default), 'w1600' for detail/hero images.
// spinner: show a loading indicator until the photo arrives (heroes, full-screen viewer).
export function CoverImage({ uri, style, fallbackColor, label, resizeMode = 'cover', variant = 'w800', spinner = false }) {
  const sources = useMemo(() => imageSources(uri, variant), [uri, variant]);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setAttempt(0); setLoaded(false); }, [uri, variant]);
  const src = sources[attempt];

  if (!src) {
    return (
      <View style={[style, styles.fallback, { backgroundColor: fallbackColor }]}>
        {label ? <AppText variant="label" color="#FFFFFF">{label}</AppText> : null}
      </View>
    );
  }
  const contain = resizeMode === 'contain';
  return (
    <View style={[style, styles.frame]}>
      {contain && loaded ? (
        // A photo shown whole (never cropped) rarely fills its frame: instead of bars of
        // flat colour, the frame shows the same photo blurred and darkened behind it.
        <>
          <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={28} accessible={false} />
          <View style={[StyleSheet.absoluteFill, styles.dim]} pointerEvents="none" />
        </>
      ) : null}
      {spinner && !loaded ? (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <ActivityIndicator color={colors.textLo} accessibilityLabel="Loading photo" />
        </View>
      ) : null}
      <Image
        source={{ uri: src }}
        style={StyleSheet.absoluteFill}
        resizeMode={resizeMode}
        onLoad={() => setLoaded(true)}
        onError={() => { setLoaded(false); setAttempt((a) => a + 1); }}
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  frame: { overflow: 'hidden', backgroundColor: colors.bgElevated },
  dim: { backgroundColor: 'rgba(11,18,32,0.55)' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
