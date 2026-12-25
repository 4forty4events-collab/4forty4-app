import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, Pressable, TextInput, Linking, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { AppText, colors, space, radius, fonts, useLayout, READING_MAX } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { KeyboardAwareView } from '../components/ui/KeyboardAwareView';
import { useLocale } from '../providers/LocaleProvider';

// Set EXPO_PUBLIC_SUPPORT_EMAIL to a mailbox that is actually read. Until then the form is
// not offered: a mailto to an address that bounces would lose the message.
const SUPPORT_EMAIL = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '').trim() || null;
const FAQS = [1, 2, 3, 4, 5];

function FaqItem({ q, a, open, onToggle }) {
  return (
    <View style={styles.faq}>
      <Pressable style={styles.faqHead} onPress={onToggle} accessibilityRole="button" aria-expanded={open}>
        <AppText variant="bodySemi" style={styles.flex}>{q}</AppText>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={colors.textLo} />
      </Pressable>
      {open ? <AppText variant="body" color={colors.textLo} style={styles.faqA}>{a}</AppText> : null}
    </View>
  );
}

export default function SupportScreen({ navigation }) {
  const { t } = useLocale();
  const { gutter } = useLayout();
  const [openItem, setOpenItem] = useState(null); // one answer at a time
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  // No support backend yet, so the form hands off to the device mail client.
  const send = async () => {
    if (!message.trim()) { Alert.alert(t('help.needMsg'), t('help.needMsgB')); return; }
    const body = `${message.trim()}\n\nPurday ${Constants.expoConfig?.version ?? ''}`;
    try {
      await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject.trim() || t('help.title'))}&body=${encodeURIComponent(body)}`);
    } catch {
      Alert.alert(t('help.noMail'), t('help.orEmail', { email: SUPPORT_EMAIL }));
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScreenHeader title={t('help.title')} onBack={() => leave(navigation)} />
      <KeyboardAwareView>
        <ScrollView style={styles.flex} contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]} keyboardShouldPersistTaps="handled">
          <View style={styles.measure}>
            <AppText variant="heading" accessibilityRole="header" style={styles.section}>{t('help.faq')}</AppText>
            {FAQS.map((n) => (
              <FaqItem key={n} q={t(`help.q${n}`)} a={t(`help.a${n}`)} open={openItem === n} onToggle={() => setOpenItem((cur) => (cur === n ? null : n))} />
            ))}

            <AppText variant="heading" accessibilityRole="header" style={styles.section}>{t('help.contact')}</AppText>
            {SUPPORT_EMAIL ? (
              <View style={styles.form}>
                <AppText variant="body" color={colors.textLo}>{t('help.stuck')}</AppText>
                <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder={t('help.subject')} aria-label={t('help.subject')} placeholderTextColor={colors.textMute} returnKeyType="next" />
                <TextInput style={[styles.input, styles.textarea]} value={message} onChangeText={setMessage} placeholder={t('help.msg')} aria-label={t('help.msg')} placeholderTextColor={colors.textMute} multiline textAlignVertical="top" />
                <Button label={t('help.send')} onPress={send} />
                <AppText variant="meta" color={colors.textMute}>{t('help.orEmail', { email: SUPPORT_EMAIL })}</AppText>
              </View>
            ) : (
              <AppText variant="body" color={colors.textLo}>{t('help.closed')}</AppText>
            )}
          </View>
        </ScrollView>
      </KeyboardAwareView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  flex: { flex: 1 },
  content: { paddingBottom: space.huge * 2 },
  measure: { width: '100%', maxWidth: READING_MAX },
  section: { marginTop: space.xl, marginBottom: space.sm },
  faq: { borderBottomWidth: 1, borderBottomColor: colors.line },
  faqHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.md },
  faqA: { paddingBottom: space.lg, paddingEnd: space.xl },
  form: { gap: space.md },
  input: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, color: colors.textHi, fontFamily: fonts.body, fontSize: 16 },
  textarea: { minHeight: 120 },
});
