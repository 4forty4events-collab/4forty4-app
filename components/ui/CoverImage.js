// A cover photo that degrades honestly. It tries the optimised copy first (when one
// exists for this photo), then the original, and if both fail (offline, a dead link,
// a storage outage) the space shows the place's category colour and name instead of
// an empty dark box. While loading, the same category colour sits behind the photo.
// Nothing pretends to be a photo.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { AppText, colors } from '../../lib/theme';
import { imageSources } from '../../lib/images/variants';

// variant: 'w800' for cards/thumbnails (default), 'w1600' for detail/hero images.
export function CoverImage({ uri, style, fallbackColor, label, resizeMode = 'cover', variant = 'w800' }) {
  const sources = useMemo(() => imageSources(uri, variant), [uri, variant]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setAttempt(0); }, [uri, variant]);
  const src = sources[attempt];
  if (src && resizeMode === 'contain') {
    // A photo shown whole (never cropped) rarely fills its frame. Instead of bars of
    // flat colour, the frame shows the same photo blurred and darkened behind it.
    return (
      <View style={[style, styles.frame]}>
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={28} accessible={false} />
        <View style={[StyleSheet.absoluteFill, styles.dim]} pointerEvents="none" />
        <Image
          source={{ uri: src }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          onError={() => setAttempt((a) => a + 1)}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }
  if (src) {
    return (
      <Image
        source={{ uri: src }}
        style={[{ backgroundColor: fallbackColor }, style]}
        resizeMode={resizeMode}
        onError={() => setAttempt((a) => a + 1)}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[style, styles.fallback, { backgroundColor: fallbackColor }]}>
      {label ? <AppText variant="label" color="#FFFFFF">{label}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
  frame: { overflow: 'hidden', backgroundColor: colors.bgElevated },
  dim: { backgroundColor: 'rgba(11,18,32,0.55)' },
});
