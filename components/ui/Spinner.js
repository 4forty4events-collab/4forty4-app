import React from 'react';
import { View } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';
import { colors } from '../../lib/theme';
import { RouteLoader } from './RouteMark';

// The app's loading mark (the route, filling stop by stop), with its screen-reader name
// in the app's language. Same props as ActivityIndicator: size 'small' | 'large', color.
export function Spinner({ size = 'small', color = colors.accent, style, accessibilityLabel }) {
  const { t } = useLocale();
  return (
    <View role="progressbar" accessible accessibilityLabel={accessibilityLabel ?? t('err.loading')} style={[{ alignItems: 'center', justifyContent: 'center', padding: 4 }, style]}>
      <RouteLoader color={color} size={size === 'large' ? 1.3 : 0.8} />
    </View>
  );
}
