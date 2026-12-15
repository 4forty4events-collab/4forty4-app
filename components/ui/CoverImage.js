// A cover photo that degrades honestly. If there's no URL, or the image fails to load
// (offline, a dead link, a storage outage), the space shows the place's category
// colour and name instead of an empty dark box. Nothing pretends to be a photo.
import React, { useEffect, useState } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { AppText } from '../../lib/theme';

export function CoverImage({ uri, style, fallbackColor, label, resizeMode = 'cover' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  if (uri && !failed) {
    return <Image source={{ uri }} style={style} resizeMode={resizeMode} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[style, styles.fallback, { backgroundColor: fallbackColor }]}>
      {label ? <AppText variant="label" color="rgba(255,255,255,0.92)">{label}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center' },
});
