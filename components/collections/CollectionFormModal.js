import { fitSheet } from '../ui/KeyboardAwareView';
import { CollectionGlyph, COLLECTION_ICONS } from './CollectionGlyph';
import React, { useState, useEffect } from 'react';
import { Modal, View, TextInput, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

const EMOJI = COLLECTION_ICONS;

// Create-or-rename a collection. One modal, two modes: pass `initial` (name/emoji)
// to edit, omit to create. Keeps its own draft state so the parent just handles the
// submit. Emoji is optional flavor — a small curated set, no keyboard picker.
export function CollectionFormModal({ visible, initial, submitting, onSubmit, onClose }) {
  const { t, isRTL } = useLocale();
  const editing = !!initial;
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(EMOJI[0]);

  useEffect(() => {
    if (visible) {
      setName(initial?.name ?? '');
      setEmoji(initial?.emoji ?? EMOJI[0]);
    }
  }, [visible, initial]);

  const canSubmit = name.trim().length > 0 && !submitting;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheet}>
        <View style={styles.handle} />
        <AppText variant="title">{editing ? t('sv.rename') : t('sv.newCol')}</AppText>

        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('sv.namePh')}
          accessibilityLabel={t('sv.nameA11y')}
          placeholderTextColor={colors.textMute}
          style={[styles.input, isRTL && { textAlign: 'right', writingDirection: 'rtl' }]}
          maxLength={60}
          autoFocus
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.emojiRow} keyboardShouldPersistTaps="handled">
          {EMOJI.map((e) => (
            <TouchableOpacity
              key={e}
              onPress={() => setEmoji(e)}
              accessibilityRole="button"
              accessibilityLabel={t('sv.icon', { e })}
              aria-pressed={emoji === e}
              style={[styles.emojiBtn, emoji === e && styles.emojiBtnActive]}
            >
              <CollectionGlyph value={e} size={22} color={emoji === e ? colors.onMark : colors.accent} />
            </TouchableOpacity>
          ))}
        </ScrollView>

        <TouchableOpacity
          style={[styles.submit, !canSubmit && styles.submitDisabled]}
          disabled={!canSubmit}
          accessibilityRole="button"
          onPress={() => onSubmit({ name: name.trim(), emoji })}
        >
          <AppText variant="bodySemi" color={colors.onAccent}>{editing ? t('sv.save') : t('sv.create')}</AppText>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancel} onPress={onClose} accessibilityRole="button">
          <AppText variant="meta" color={colors.textLo}>{t('sv.cancel')}</AppText>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { ...fitSheet, position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, padding: space.lg, paddingBottom: space.xxl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.base },
  input: { marginTop: space.base, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, color: colors.textHi, fontSize: 16 },
  emojiRow: { gap: space.sm, paddingVertical: space.base },
  emojiBtn: { width: 46, height: 46, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong },
  emojiBtnActive: { borderColor: colors.mark, backgroundColor: colors.mark },
  submit: { marginTop: space.sm, backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  submitDisabled: { opacity: 0.5 },
  cancel: { marginTop: space.sm, paddingVertical: space.md, alignItems: 'center' },
});
