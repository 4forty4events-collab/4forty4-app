import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { useGoogleAuth } from '../../lib/auth/useGoogleAuth';
import { useLocale } from '../../providers/LocaleProvider';
import { SUPPORTED_LANGUAGES } from '../../lib/i18n/languages';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { BrandLogo } from '../common/BrandLogo';
import { Spinner } from '../ui/Spinner';
import { InAppBrowserNote } from './InAppBrowserNote';

// Premium in-tab auth gateway (dark). Continue with Google is the primary action;
// a quiet "Continue as guest" sits beneath it. On successful sign-in the parent
// (Profile tab) hot-swaps to the dashboard via the session state change.
export function AuthGateway({ onGuest }) {
  const { t, language, setLanguage } = useLocale();
  const { signIn, loading, error } = useGoogleAuth();

  return (
    <View style={styles.wrap}>
      <View style={styles.brandBlock}>
        <BrandLogo variant="symbol" size="lg" style={styles.logo} />
        <AppText variant="title" style={styles.title}>{t('gateway.title')}</AppText>
        <AppText variant="body" color={colors.textLo} style={styles.subtitle}>{t('gateway.subtitle')}</AppText>
      </View>

      <View style={styles.actions}>
        <InAppBrowserNote />
        <TouchableOpacity accessibilityRole="button" style={styles.googleBtn} onPress={signIn} disabled={loading} activeOpacity={0.85}>
          {loading ? (
            <Spinner color={colors.textHi} />
          ) : (
            <>
              <AppText style={styles.googleG} color="#6AA9FF">G</AppText>
              <AppText variant="bodySemi">{t('gateway.continueGoogle')}</AppText>
            </>
          )}
        </TouchableOpacity>

        {error ? <AppText variant="label" color={colors.danger} style={styles.error}>{error}</AppText> : null}

        <TouchableOpacity accessibilityRole="button" style={styles.guestBtn} onPress={onGuest} disabled={loading} hitSlop={8}>
          <AppText variant="bodyMed" color={colors.textLo}>{t('gateway.continueGuest')}</AppText>
        </TouchableOpacity>
      </View>

      {/* Reading Purday in one's own language needs no account. Each is written in itself. */}
      <View style={styles.languages} role="group" aria-label={t('settings.language')}>
        {SUPPORTED_LANGUAGES.map((l) => (
          <TouchableOpacity key={l.code} accessibilityRole="button" aria-pressed={language === l.code} onPress={() => setLanguage(l.code)} style={styles.language}>
            <AppText variant="label" color={language === l.code ? colors.textHi : colors.textLo} style={language === l.code ? styles.languageOn : null}>{l.label}</AppText>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 28, backgroundColor: colors.bgBase, width: '100%', maxWidth: 520, alignSelf: 'center' },
  brandBlock: { alignItems: 'center', marginBottom: 40 },
  // Size comes from BrandLogo's `lg` preset; only spacing is set here.
  logo: { marginBottom: 22 },
  title: { textAlign: 'center', marginBottom: space.sm },
  subtitle: { textAlign: 'center', lineHeight: 22, paddingHorizontal: 6 },
  actions: { gap: space.base },
  googleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.lg, paddingVertical: 16 },
  googleG: { fontSize: 18, fontFamily: fonts.bodyBold },
  error: { lineHeight: 19 },
  languages: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: 28 },
  language: { minHeight: 44, minWidth: 64, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center' },
  languageOn: { textDecorationLine: 'underline' },
  guestBtn: { alignItems: 'center', paddingVertical: space.sm },
});
