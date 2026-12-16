// "What are you after?" — one tap that sets the kind of search people actually do.
// Each intent is just filters over the same catalogue query; nothing is invented.
import { hoursStatus } from '../live/venueHours';

export const INTENTS = [
  { key: 'food', categories: ['restaurant', 'cafe'] },
  { key: 'do', categories: ['culture', 'tourism', 'outdoor', 'entertainment', 'sports', 'wellness'] },
  { key: 'stay', categories: ['hotel'] },
  { key: 'night', categories: ['nightlife'] },
  { key: 'events', kinds: ['event'] },
  { key: 'open', openNow: true },
  { key: 'near', near: true },
];

export const intentOf = (key) => INTENTS.find((i) => i.key === key) ?? null;

// "Open now" can only be known for places that publish opening hours; others are left
// out (and the screen says so), never assumed open.
export const openNowFilter = (now) => (it) => it.kind === 'venue' && !!it.hours && !!hoursStatus(it.hours, now)?.open;
