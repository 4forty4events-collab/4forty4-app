// Where a place's facts come from, said where they are shown (venue_attributions). OpenStreetMap asks for its
// credit wherever its data appears; hours read on the place's own site say when they were read. Rows from
// Google keep their own line at the foot of the page.
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { supabase } from '../../lib/supabase';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { placeSources } from '../../lib/live/placeSources';

export function PlaceSource({ venueId, hours }) {
  const { t, language } = useLocale();
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let active = true;
    setRows([]);
    if (!venueId) return undefined;
    supabase.from('venue_attributions').select('field, source, source_ref, retrieved_at').eq('venue_id', venueId).in('field', ['name', 'position', 'hours'])
      .then(({ data }) => { if (active) setRows(data ?? []); });
    return () => { active = false; };
  }, [venueId]);
  const s = placeSources(rows, !!hours);
  if (!s.hours && !s.osm) return null;
  const date = s.hours?.at ? new Date(s.hours.at).toLocaleDateString(intlLocale(language), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return (
    <View style={{ marginTop: space.sm, gap: 2 }}>
      {s.hours ? <AppText variant="caption" color={colors.textLo}>{t(s.hours.kind === 'osm' ? 'place.hoursOsm' : 'place.hoursSite', { host: s.hours.host, date })}</AppText> : null}
      {s.osm ? (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
          <AppText variant="caption" color={colors.textLo} style={{ textDecorationLine: 'underline' }}>{t('place.osmCredit')}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
