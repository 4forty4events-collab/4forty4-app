// The catalogue behind a wish, and the answer to it. The pool is the planner's own (lib/plans),
// read once and kept ten minutes, so typing more words asks the server nothing.
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { normalizeVenue } from '../feed';
import { placesPool } from '../plans';
import { useProgramme } from '../events/useProgramme';
import { eventBucket, eventTown } from '../events/status';
import { layOut, hhmm } from '../architect/day';
import { datedFor, recommend, wantsPlan } from './recommend';
import { isOuting, planAsked } from './ask';
import { fold, inCity } from './understand';

// Things that happen on a date and that people ask for as if they were places: the programme answers too.
const HAPPENS = { live: { kind: 'concert', cats: ['concert', 'music', 'nightlife', 'festival'] }, workshop: { kind: 'any', cats: null, title: /atelier|workshop|poterie|pottery|ceramique|masterclass|ورشه/ } };
export const happens = (u) => u?.dated ?? (u?.unknown.includes('workshop') ? HAPPENS.workshop : u?.wants.includes('live') ? HAPPENS.live : null);

export function useWish(u, { market, coords, now, taste = null }) {
  const pool = useQuery({ queryKey: ['wishPool', market], queryFn: () => placesPool(market, normalizeVenue), enabled: !!u, staleTime: 10 * 60e3 });
  const events = useProgramme(market, !!happens(u)); const minute = Math.floor(now.getTime() / 300e3); // the answer moves with the clock, in steps of five minutes
  const found = useMemo(() => (u && pool.data ? recommend(pool.data.venues, u, { now, coords, menus: pool.data.menus, market, taste, limit: 48 }) : null), [u, pool.data, coords, minute, market, taste]); // eslint-disable-line react-hooks/exhaustive-deps
  const dated = useMemo(() => (happens(u) && events.data ? datedFor(events.data, { ...u, dated: happens(u) }, { bucket: (e) => eventBucket(e), now: Date.now(), inTown: (e) => (!happens(u).title || happens(u).title.test(fold(e.title))) && (!u.city || inCity(`${eventTown(e) ?? ''} ${e.venueName ?? ''} ${e.title}`, u.city)) && (!u.place || fold(`${eventTown(e) ?? ''} ${e.venueName ?? ''} ${e.title}`).includes(` ${fold(u.place).trim()} `)) }) : null), [u, events.data, minute]); // eslint-disable-line react-hooks/exhaustive-deps
  // A programme takes longer to work out than a list, so the list is on screen first.
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    setPlan(null); if (!u || !pool.data || (u.steps.length < 2 && !wantsPlan(u) && !isOuting(u))) return undefined;
    const id = setTimeout(() => { const p = planAsked(pool.data.venues, u, { now, coords, menus: pool.data.menus, market, taste }); setPlan(p?.stops.length && !p.laid ? { ...p, laid: layOut(p.stops.map((s) => s.item), { date: p.date, start: hhmm(p.start), at: p.stops.map((s) => s.arrive), budget: u.budget ?? Infinity, people: u.people ?? 1, who: u.who, market }, { menus: pool.data.menus }) } : p); }, 30);
    return () => clearTimeout(id);
  }, [u, pool.data, coords, minute, market]); // eslint-disable-line react-hooks/exhaustive-deps
  return { found, dated, plan, isLoading: !!u && (pool.isPending || (!!u.dated && events.isPending)), isError: pool.isError && !pool.data, retry: pool.refetch };
}
