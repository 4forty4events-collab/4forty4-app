import React, { useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { CATEGORIES, categoryLabel, HIDDEN_CATEGORIES } from '../../lib/categories';

// "My Picks" — a place you know that Purday doesn't have yet.
// Everything entered here is shown back as yours and is never used for verification
// (check-ins against it can't be confirmed; it never enters the shared catalog).

const CATS = CATEGORIES.filter((c) => !HIDDEN_CATEGORIES.includes(c));

export function CustomPlaceForm({ onSubmit, busy, submitLabel = 'Add', currency }) {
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
        Details you enter are shown as yours — Purday hasn’t checked them.
      </AppText>
      {field('NAME', name, setName, { placeholder: 'Place name', maxLength: 120 })}
      <AppText variant="caption" color={colors.textMute}>CATEGORY (OPTIONAL)</AppText>
      <View style={styles.cats}>
        {CATS.map((c) => <Chip key={c} label={categoryLabel(c)} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />)}
      </View>
      {field('ADDRESS OR AREA (OPTIONAL)', address, setAddress, { placeholder: 'Street, neighbourhood…', maxLength: 200 })}
      {field(`YOUR COST ESTIMATE PER PERSON (${currency ?? ''}, OPTIONAL)`, estCost, setEstCost, { keyboardType: 'numeric', placeholder: 'e.g. 1200' })}
      {field('PHONE (OPTIONAL)', phone, setPhone, { keyboardType: 'phone-pad', maxLength: 40 })}
      {field('WEBSITE (OPTIONAL)', website, setWebsite, { autoCapitalize: 'none', keyboardType: 'url', maxLength: 300 })}
      {field('NOTES (OPTIONAL)', notes, setNotes, { multiline: true, maxLength: 280 })}
      <Button
        label={submitLabel}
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
