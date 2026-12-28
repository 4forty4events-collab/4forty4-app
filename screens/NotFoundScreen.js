// An address that leads nowhere: say so, and offer the way back in.
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, colors, space } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { useLocale } from '../providers/LocaleProvider';

export default function NotFoundScreen({ navigation }) {
  const { t } = useLocale();
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.words}>
        <AppText variant="display" accessibilityRole="header">{t('lost.title')}</AppText>
        <AppText variant="body" color={colors.textLo}>{t('lost.body')}</AppText>
        <View style={styles.row}>
          <Button label={t('lost.go')} full={false} onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Main' }] })} />
          <Button label={t('lost.find')} full={false} variant="secondary" onPress={() => navigation.replace('Search')} />
        </View>
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgBase, justifyContent: 'center' }, words: { gap: space.md, padding: space.xl, maxWidth: 560, width: '100%', alignSelf: 'center' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, paddingTop: space.sm },
});
