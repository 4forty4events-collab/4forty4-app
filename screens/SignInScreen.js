import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useGoogleAuth } from '../lib/auth/useGoogleAuth';
import { AppText, colors, space } from '../lib/theme';
import { Button } from '../components/ui/Button';

// Google sign-in. One shared implementation (useGoogleAuth): an auth session on
// native, a same-tab redirect on the web (finished by lib/auth/webOAuthReturn).
// SessionProvider's onAuthStateChange picks the session up.
export default function SignInScreen({ navigation }) {
  const { signIn, loading, error } = useGoogleAuth();
  const signInWithGoogle = async () => {
    if (await signIn()) navigation.goBack();
  };

  return (
    <View style={styles.container}>
      <AppText variant="display" style={styles.title}>Welcome to Purday</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.subtitle}>Sign in to save spots and build plans.</AppText>

      <Button label="Continue with Google" variant="secondary" loading={loading} onPress={signInWithGoogle} />

      {error ? <AppText variant="label" color={colors.danger} style={styles.error}>{error}</AppText> : null}

      <Button label="Not now" variant="ghost" textColor={colors.textLo} loading={false} onPress={() => navigation.goBack()} style={styles.cancel} />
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
