// A realtime topic unique to one subscriber.
//
// supabase-js hands back the EXISTING channel when a topic is reused. If two mounted
// components (Discover's Tonight shelf and the Tonight screen, two tabs of one thread)
// ask for the same topic, the second gets a channel that is already subscribed, and
// adding a listener to it throws "cannot add postgres_changes callbacks ... after
// subscribe()" - which blanked the whole app. Every subscriber therefore gets its own
// topic; the filter, not the topic, decides which rows arrive.
let n = 0;
export function uniqueTopic(base) {
  n += 1;
  return `${base}:${n.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
