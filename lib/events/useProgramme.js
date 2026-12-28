import { useQuery } from '@tanstack/react-query';
import { fetchProgramme } from './eventsRepository';

// The dated programme, one cached copy for every screen that shows any of it.
export const useProgramme = (market, enabled = true) => useQuery({ queryKey: ['comingUp', market], queryFn: () => fetchProgramme(market), enabled: !!market && enabled, staleTime: 5 * 60e3 });
