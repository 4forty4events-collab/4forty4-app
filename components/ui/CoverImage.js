// A cover photo that degrades honestly. It tries the optimised copy first (when one
// exists for this photo), then the original. While a photo loads, its frame is a calm
// neutral surface (with a spinner where asked), not a block of colour. If every source
// fails (offline, a dead link, a storage outage), or there is no photo, the frame shows
// the place's category colour and name. Nothing pretends to be a photo. A photo still
// loading after SLOW_MS (a slow external site) shows that same honest fallback beneath it,
// so a card is never left blank; the photo covers it if it does arrive.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Image, StyleSheet, PixelRatio } from 'react-native';
import { AppText, colors, tint } from '../../lib/theme';
import { imageSources, imageVariant } from '../../lib/images/variants';
import { Spinner } from './Spinner';

export const SLOW_MS = 6000;

// variant: 'w800' for cards/thumbnails (default), 'w1600' for detail/hero images.
// spinner: show a loading indicator until the photo arrives (heroes, full-screen viewer).
export function CoverImage({ uri, style, fallbackColor, label, resizeMode = 'cover', variant = 'card', spinner = false }) {
  // A card waits for its first layout so it can ask for the size its frame needs on this
  // screen (400 / 600 / 800); it never steps down to a smaller size once measured.
  const sized = (variant === 'card' || variant === 'w800') && imageVariant(uri, variant) !== uri;
  const [fitW, setFitW] = useState(0);
  const onLayout = sized ? (e) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > fitW) setFitW(w);
  } : undefined;
  const fit = sized && fitW ? { width: fitW, dpr: PixelRatio.get() } : undefined;
  const fitKey = fit ? imageVariant(uri, variant, fit) : null;
  const sources = useMemo(() => (sized && !fit ? [] : imageSources(uri, variant, fit)), [uri, variant, fitKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => { setAttempt(0); setLoaded(false); setSlow(false); }, [uri, variant]);
  const src = sources[attempt];
  useEffect(() => {
    if (!src || loaded) return undefined;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [src, loaded]);

  if (sized && !fit) {
    // first frame: measure, then load the right size (no wasted download at a guessed size)
    return <View style={[style, styles.frame]} onLayout={onLayout} />;
  }
  if (!src) {
    return (
      <View style={[style, styles.fallback, { backgroundColor: fallbackColor }]}>
        {label ? <AppText variant="label" color="#FFFFFF">{label}</AppText> : null}
      </View>
    );
  }
  const contain = resizeMode === 'contain';
  return (
    <View style={[style, styles.frame]} onLayout={onLayout}>
      {contain && loaded ? (
        // A photo shown whole (never cropped) rarely fills its frame: instead of bars of
        // flat colour, the frame shows the same photo blurred and darkened behind it.
        <>
          <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={28} accessible={false} />
          <View style={[StyleSheet.absoluteFill, styles.dim]} pointerEvents="none" />
        </>
      ) : null}
      {slow && !loaded ? (
        <View style={[StyleSheet.absoluteFill, styles.fallback, { backgroundColor: fallbackColor }]} pointerEvents="none">
          {label ? <AppText variant="label" color="#FFFFFF">{label}</AppText> : null}
        </View>
      ) : null}
      {spinner && !loaded && !slow ? (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <Spinner color={colors.textLo} />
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
  frame: { overflow: 'hidden', backgroundColor: colors.bgElevated2 },
  dim: { backgroundColor: tint(colors.shade, 0.55) },
  center: { alignItems: 'center', justifyContent: 'center' },
});
