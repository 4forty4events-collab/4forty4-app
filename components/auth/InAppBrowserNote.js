import React, { useState } from 'react';
import { View, Platform } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { Button } from '../ui/Button';
import { useLocale } from '../../providers/LocaleProvider';
import { inAppBrowser, returnPath } from '../../lib/auth/returnTo';
import { copyText, webBase } from '../../lib/share';

// Opened from a link inside Instagram, Facebook and the like, Google sign-in is refused by
// Google itself. Say so before the attempt, and hand over the link to open elsewhere.
export function InAppBrowserNote() {
  const { t } = useLocale();
  const [done, setDone] = useState(false);
  if (Platform.OS !== 'web' || !inAppBrowser()) return null;
  const url = webBase() + returnPath(window.location.pathname + window.location.search);
  return (
    <View style={{ gap: space.sm, paddingVertical: space.base, marginBottom: space.base, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line }}>
      <AppText variant="body">{t('join.inApp')}</AppText>
      <AppText variant="meta" selectable color={colors.textLo}>{url}</AppText>
      <Button label={t(done ? 'join.copied' : 'join.copyLink')} icon="link" variant="secondary" full={false} onPress={async () => setDone(await copyText(url))} />
    </View>
  );
}
