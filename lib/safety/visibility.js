// Client-side visibility filtering.
//
// Read this before adding a call: these helpers are NOT what makes blocking work.
//
// A block is enforced in the database — RLS policies on posts, stories, comments, likes,
// follows, reviews, questions, answers, direct messages and trip messages all AND in
// `not (author = any (blocked_user_ids()))`, and insert triggers refuse a blocked
// person's writes. A client that never imported this file would still see nothing from
// someone it blocked, and could not be messaged by them.
//
// What survives to here is the part RLS deliberately does not do:
//
//   MUTES — a mute is an editorial preference, not a safety boundary. Enforcing it in
//   RLS would mean a muted person's own profile opened empty when you visited it, which
//   is wrong: you muted them in your feed, you did not make them disappear. So mutes are
//   applied at the surfaces that are feeds, and nowhere else.
//
//   RANKING — rankFeed() runs over rows already in memory and merges several sources
//   (moments, review-posts). Filtering after the merge is the only point where all of
//   them are in one array.
//
// Everything here is pure, so it can be unit-tested and memoized on its inputs.

// How to find the author id on each of the shapes the feed carries. Feed rows use
// `ownerId` (posts) or `author.id` (review-posts); story groups key on `id` (the group
// IS an author); conversations use `otherId`.
function defaultAuthorId(row) {
  return row?.ownerId ?? row?.author?.id ?? row?.userId ?? row?.user_id ?? null;
}

// Drop every row whose author is in `hidden`. A null/absent hidden set means "filter
// nothing" — failing open is correct here precisely BECAUSE this layer only handles
// mutes: the safety-critical half has already happened server-side.
export function filterHidden(rows, hidden, authorId = defaultAuthorId) {
  // Return `rows` untouched — NOT `rows ?? []`. Coercing undefined to an empty array
  // here would erase the difference between "still loading" and "nothing to show", and
  // every feed that renders an empty state off `data.length` would flash it on first
  // paint before the query resolves.
  if (!rows?.length || !hidden || hidden.size === 0) return rows;
  return rows.filter((r) => {
    const id = authorId(r);
    return !id || !hidden.has(id);
  });
}

// Story groups are keyed BY author, so the whole group goes or stays.
export function filterHiddenStories(groups, hidden) {
  return filterHidden(groups, hidden, (g) => g?.id ?? null);
}

// A conversation is identified by the other participant.
export function filterHiddenConversations(convos, hidden) {
  return filterHidden(convos, hidden, (c) => c?.otherId ?? null);
}

// Activity rows name an actor and sometimes a second person (a 'followed' row). Either
// being hidden should take the row: "someone you muted followed someone" is still them
// in your feed.
export function filterHiddenActivity(rows, hidden) {
  if (!rows?.length || !hidden || hidden.size === 0) return rows;
  return rows.filter((r) => !hidden.has(r?.actor_id) && !hidden.has(r?.subject_id));
}
