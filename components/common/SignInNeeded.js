import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space } from '../../lib/theme';
import { Button } from '../ui/Button';
import { useLocale } from '../../providers/LocaleProvider';

// A private page opened from a link while signed out. Signing in comes back to it.
export function SignInNeeded({ navigation, text }) {
  const { t } = useLocale();
  return (
    <SafeAreaView style={styles.page}>
      <AppText variant="body" color={colors.textLo} style={styles.text}>{text}</AppText>
      <Button label={t('common.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgBase, alignItems: 'center', justifyContent: 'center', gap: space.base, padding: space.xl },
  text: { textAlign: 'center', maxWidth: 420 },
});
