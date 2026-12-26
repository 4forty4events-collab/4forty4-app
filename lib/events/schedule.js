// When to look at a source again, and what to do with an event whose page stopped mentioning
// it. Pure. A source that gives dates is read daily; a quiet one less and less; a failing one
// backs off so a dead site costs nothing, but is never given up on.
const DAY = 864e5;
const NEVER = ['robots', 'social_by_hand', 'address_refused', 'no_page']; // asking more often won't help
export function nextCheck(org, result, now = Date.now()) {
  const fails = result.failure ? (org.fails ?? 0) + 1 : 0;
  const quiet = result.failure ? org.quiet ?? 0 : result.items.length + (result.unchanged?.length ?? 0) ? 0 : (org.quiet ?? 0) + 1;
  const days = result.failure ? (NEVER.includes(result.failure) ? 30 : Math.min(30, 2 ** (fails - 1))) : quiet === 0 ? 1 : Math.min(14, 2 ** quiet);
  return { fails, quiet, next_check_at: new Date(now + days * DAY).toISOString() };
}
// A page can lose a date for an hour. After three misses in a row the app says the date needs
// checking (lib/events/status.js); nothing is hidden or deleted, and one good reading clears it.
export const MISSES = 3;
export function missesAfter(misses, outcome) {
  if (outcome === 'failed') return misses ?? 0; // no answer says nothing about the event
  return outcome === 'gone' ? (misses ?? 0) + 1 : 0;
}
