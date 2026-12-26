import React from 'react';
import { leave } from '../lib/leave';
import { View, StyleSheet } from 'react-native';
import { useGoogleAuth } from '../lib/auth/useGoogleAuth';
import { AppText, colors, space } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { InAppBrowserNote } from '../components/auth/InAppBrowserNote';
import { useLocale } from '../providers/LocaleProvider';

// Google sign-in. One shared implementation (useGoogleAuth): an auth session on
// native, a same-tab redirect on the web (finished by lib/auth/webOAuthReturn).
// SessionProvider's onAuthStateChange picks the session up.
export default function SignInScreen({ navigation }) {
  const { t } = useLocale();
  const { signIn, loading, error } = useGoogleAuth();
  const signInWithGoogle = async () => {
    if (await signIn()) leave(navigation);
  };

  return (
    <View style={styles.container}>
      <AppText variant="display" style={styles.title}>{t('pp.welcome')}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.subtitle}>{t('pp.signSub')}</AppText>

      <InAppBrowserNote />
      <Button label={t('pp.google')} variant="secondary" loading={loading} onPress={signInWithGoogle} />

      {error ? <AppText variant="label" color={colors.danger} style={styles.error}>{error}</AppText> : null}

      <Button label={t('pp.notNow')} variant="ghost" textColor={colors.textLo} loading={false} onPress={() => leave(navigation)} style={styles.cancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: colors.bgBase },
  title: { marginBottom: space.sm },
  subtitle: { marginBottom: space.xxl },
  error: { marginTop: space.base, textAlign: 'center', lineHeight: 20 },
  cancel: { marginTop: space.md },
});
