import React from 'react';
import { ActivityIndicator } from 'react-native';
import { useLocale } from '../../providers/LocaleProvider';

// ActivityIndicator with its screen-reader name in the app's language.
export function Spinner(props) {
  const { t } = useLocale();
  return <ActivityIndicator accessibilityLabel={t('err.loading')} {...props} />;
}
