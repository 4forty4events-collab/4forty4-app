// "From example.dz, read 24 Dec 2026. Prices may have changed.": where a published menu came
// from and when, read from its 'menu' provenance row (Design Bible: nothing shown without a source).
import React, { useEffect, useState } from 'react';
import { AppText, colors } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

export function MenuSource({ venueId, hasPrices = true }) {
  const { t, language } = useLocale();
  const [row, setRow] = useState(null);
  useEffect(() => {
    let active = true;
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('source_ref, retrieved_at').eq('venue_id', venueId).eq('field', 'menu').maybeSingle()
      .then(({ data }) => { if (active) setRow(data ?? null); });
    return () => { active = false; };
  }, [venueId]);
  const host = hostOf(row?.source_ref);
  if (!host) return null;
  const date = row.retrieved_at ? new Date(row.retrieved_at).toLocaleDateString(intlLocale(language), { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  return (
    <AppText variant="caption" color={colors.textLo} style={{ marginTop: -8, marginBottom: 12 }}>
      {t(hasPrices ? 'place.menuSource' : 'place.menuSourceNoPrices', { host, date: date ?? '' })}
    </AppText>
  );
}
