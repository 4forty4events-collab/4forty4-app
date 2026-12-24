// "Located inside Garden City": a business inside a mall, hotel or complex keeps its own name and
// category; the parent is location context. Read from the 'parent' provenance row (Design Bible:
// shown only when a recorded source says so).
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';

export function parentName(ref) {
  // "Garden City (https://… lists this business)" -> "Garden City"
  return String(ref ?? '').replace(/\s*\(.*$/, '').trim() || null;
}

export function ParentPlace({ venueId }) {
  const { t } = useLocale();
  const [parent, setParent] = useState(null);
  useEffect(() => {
    let active = true;
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('source_ref').eq('venue_id', venueId).eq('field', 'parent').maybeSingle()
      .then(({ data }) => { if (active) setParent(parentName(data?.source_ref)); });
    return () => { active = false; };
  }, [venueId]);
  if (!parent) return null;
  return (
    <View style={styles.row} accessibilityRole="text">
      <Icon name="pin" size={14} color={colors.textLo} />
      <AppText variant="caption" color={colors.textLo}>{t('place.locatedInside', { parent })}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space?.xs ?? 4, marginTop: space?.xs ?? 4 },
});
