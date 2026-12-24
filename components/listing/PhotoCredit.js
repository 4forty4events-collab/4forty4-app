// Credit line for the licensed photo on screen (cover or gallery). CC BY and CC BY-SA require the author and licence to be
// shown where the photo appears; the facts live in venue_attributions (field 'cover': source page,
// licence, credit). Renders nothing when the cover has no such row (the business's own or
// first-party photos need none), so it never invents a credit.
import React, { useEffect, useState } from 'react';
import { Pressable, Linking, StyleSheet } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';

export function PhotoCredit({ venueId, url, isCover = true }) {
  // One row per licensed photo: field 'cover' for the hero, 'photo:<image URL>' for gallery photos.
  const { t } = useLocale();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let active = true;
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('field, source_ref, licence, credit').eq('venue_id', venueId).or('field.eq.cover,field.like.photo:%')
      .then(({ data }) => { if (active) setRows(data ?? []); });
    return () => { active = false; };
  }, [venueId]);
  const row = (rows ?? []).find((r) => (isCover ? r.field === 'cover' : r.field === `photo:${url}`));
  if (!row?.credit || !row?.licence) return null;
  const label = t('place.photoCredit', { author: row.credit, licence: row.licence });
  return (
    <Pressable onPress={() => row.source_ref && Linking.openURL(row.source_ref)} accessibilityRole="link" accessibilityLabel={label} style={styles.wrap} hitSlop={6}>
      <AppText variant="caption" color={colors.textLo} numberOfLines={2}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({ wrap: { paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: colors.bgBase } });
PhotoCredit.displayName = 'PhotoCredit';
