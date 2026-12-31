// A row of places, each saying why it is in it.
import React, { useEffect, useMemo } from 'react';
import { ShelfView } from '../discovery/ShelfView';
import { useLocale } from '../../providers/LocaleProvider';
import { reasonLine } from '../../lib/experience/words';
import { noteShown } from '../../lib/experience/memory';
import { dayKey } from '../../lib/experience/compose';

export function ReasonShelf({ rows, now, located, personal, ...rest }) {
  const { t, language } = useLocale();
  // The rating is already on the card, so the line says the rest.
  const items = useMemo(() => (rows ?? []).map((r) => ({ ...r.item, distanceM: located && r.km != null ? r.km * 1000 : null, why: reasonLine({ ...r, reasons: r.reasons.filter((x) => x.how !== 'rating') }, t, { language }) })), [rows, t, language, located]);
  const ids = items.slice(0, 5).map((i) => i.id).join(); useEffect(() => { if (personal && ids) noteShown(ids.split(','), dayKey(now)); }, [ids, personal]); // eslint-disable-line react-hooks/exhaustive-deps
  return items.length ? <ShelfView {...rest} items={items} isLoading={false} /> : null;
}
