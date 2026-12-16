import React, { useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { CATEGORIES, categoryLabel, HIDDEN_CATEGORIES } from '../../lib/categories';
import { useLocale } from '../../providers/LocaleProvider';
import { catText } from '../moment/RouteTimeline';

// "My Picks" — a place you know that Purday doesn't have yet.
// Everything entered here is shown back as yours and is never used for verification
// (check-ins against it can't be confirmed; it never enters the shared catalog).

const CATS = CATEGORIES.filter((c) => !HIDDEN_CATEGORIES.includes(c));

export function CustomPlaceForm({ onSubmit, busy, submitLabel, currency }) {
  const { t } = useLocale();
  const [name, setName] = useState('');
  const [category, setCategory] = useState(null);
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [estCost, setEstCost] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');

  const field = (label, value, set, props = {}) => (
    <>
      <AppText variant="caption" color={colors.textMute}>{label}</AppText>
      <TextInput style={styles.input} value={value} onChangeText={set} placeholderTextColor={colors.textMute} {...props} />
    </>
  );

  return (
    <View>
      <AppText variant="label" color={colors.textLo} style={styles.lead}>
        {t('cpf.lead')}
      </AppText>
      {field(t('cpf.name'), name, setName, { placeholder: t('cpf.namePh'), maxLength: 120 })}
      <AppText variant="caption" color={colors.textMute}>{t('cpf.category')}</AppText>
      <View style={styles.cats}>
        {CATS.map((c) => <Chip key={c} label={catText(c, t)} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />)}
      </View>
      {field(t('cpf.address'), address, setAddress, { placeholder: t('cpf.addressPh'), maxLength: 200 })}
      {field(t('cpf.cost', { c: currency ?? '' }), estCost, setEstCost, { keyboardType: 'numeric', placeholder: t('cpf.costPh') })}
      {field(t('cpf.phone'), phone, setPhone, { keyboardType: 'phone-pad', maxLength: 40 })}
      {field(t('cpf.website'), website, setWebsite, { autoCapitalize: 'none', keyboardType: 'url', maxLength: 300 })}
      {field(t('cpf.notes'), notes, setNotes, { multiline: true, maxLength: 280 })}
      <Button
        label={submitLabel ?? t('common.add')}
        disabled={!name.trim()}
        loading={busy}
        onPress={() => onSubmit({ name, category, address, notes, estCost, phone, website })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { marginBottom: space.md },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4, marginBottom: space.md },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgBase, paddingVertical: 11, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, marginTop: 4, marginBottom: space.md },
});
