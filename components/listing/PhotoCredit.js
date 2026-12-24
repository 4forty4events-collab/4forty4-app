// Credit line for a licensed cover photo. CC BY and CC BY-SA require the author and licence to be
// shown where the photo appears; the facts live in venue_attributions (field 'cover': source page,
// licence, credit). Renders nothing when the cover has no such row (the business's own or
// first-party photos need none), so it never invents a credit.
import React, { useEffect, useState } from 'react';
import { Pressable, Linking, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';

export function PhotoCredit({ venueId }) {
  // (2026-12-24) displayName below also gives this build a fresh bundle name: the zone cache held an
  // HTML fallback under the previous one.
  const { t } = useLocale();
  const [row, setRow] = useState(null);
  useEffect(() => {
    let active = true;
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('source_ref, licence, credit').eq('venue_id', venueId).eq('field', 'cover').maybeSingle()
      .then(({ data }) => { if (active && data?.credit && data?.licence) setRow(data); });
    return () => { active = false; };
  }, [venueId]);
  if (!row) return null;
  const label = t('place.photoCredit', { author: row.credit, licence: row.licence });
  return (
    <Pressable onPress={() => row.source_ref && Linking.openURL(row.source_ref)} accessibilityRole="link" accessibilityLabel={label} style={styles.wrap} hitSlop={6}>
      <AppText variant="caption" color={colors.textLo} numberOfLines={2}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({ wrap: { paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: colors.bgBase } });
PhotoCredit.displayName = 'PhotoCredit';
