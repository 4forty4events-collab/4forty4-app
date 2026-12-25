import React, { useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, Pressable, Linking, StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { AppText, colors, space, useLayout, READING_MAX } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { BrandLogo } from '../components/common/BrandLogo';
import { supabase } from '../lib/supabase';
import { webBase } from '../lib/share';
import { useLocale } from '../providers/LocaleProvider';

// Whether the server answers right now: a HEAD request on a public table.
function useServerStatus() {
  const [status, setStatus] = useState('checking');
  useEffect(() => {
    let alive = true;
    const probe = supabase.from('venues').select('id', { head: true }).limit(1)
      .then(({ error }) => (error ? 'down' : 'ok'), () => 'down');
    const timeout = new Promise((r) => { setTimeout(() => r('down'), 15000); });
    Promise.race([probe, timeout]).then((s) => { if (alive) setStatus(s); });
    return () => { alive = false; };
  }, []);
  return status;
}

function Row({ label, value, onPress }) {
  const inner = (
    <>
      <AppText variant="body" color={onPress ? colors.textHi : colors.textLo} style={styles.flex}>{label}</AppText>
      {value ? <AppText variant="bodyMed">{value}</AppText> : null}
      {onPress ? <Icon name="forward" size={18} color={colors.textLo} /> : null}
    </>
  );
  return onPress
    ? <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{inner}</Pressable>
    : <View style={styles.row}>{inner}</View>;
}

export default function AboutScreen({ navigation }) {
  const { t, language } = useLocale();
  const { gutter } = useLayout();
  const status = useServerStatus();
  const cfg = Constants.expoConfig ?? {};
  const build = cfg.ios?.buildNumber ?? cfg.android?.versionCode ?? null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('about.title')} onBack={() => leave(navigation)} />
      <ScrollView style={styles.flex} contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
        <View style={styles.measure}>
          <BrandLogo variant="symbol" size="lg" style={styles.logo} />
          <AppText variant="display">{t('about.lead')}</AppText>
          <AppText variant="bodyLg" color={colors.textLo} style={styles.para}>{t('about.p1')}</AppText>
          <AppText variant="bodyLg" color={colors.textLo} style={styles.para}>{t('about.p2')}</AppText>

          <AppText variant="heading" accessibilityRole="header" style={styles.section}>{t('about.more')}</AppText>
          <Row label={t('help.title')} onPress={() => navigation.navigate('Support')} />
          <Row label={t('pp.privacy')} onPress={() => Linking.openURL(`${Platform.OS === 'web' ? '' : webBase()}/privacy?lang=${language}`)} />
          <Row label={t('about.made')} value="4Forty4 Developers" />
          <Row label={t('about.owned')} value="4Forty4 Events" />
          <Row label={t('about.version')} value={cfg.version ?? null} />
          {build ? <Row label={t('about.build')} value={String(build)} /> : null}
          <Row label={t('about.server')} value={t(`about.${status}`)} />

          <AppText variant="meta" color={colors.textMute} style={styles.copy}>{`© ${new Date().getFullYear()} 4Forty4 Events`}</AppText>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  flex: { flex: 1 },
  content: { paddingBottom: space.huge * 2 },
  measure: { width: '100%', maxWidth: READING_MAX },
  logo: { width: 76, height: 88, marginTop: space.lg, marginBottom: space.xl },
  para: { marginTop: space.base },
  section: { marginTop: space.xxl, marginBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.line },
  pressed: { opacity: 0.6 },
  copy: { marginTop: space.xl },
});
