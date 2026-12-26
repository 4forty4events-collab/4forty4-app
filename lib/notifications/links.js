// Where a notification row leads, and whose avatar it shows. Pure: no I/O.
// Derive a navigable deep-link from a notification row. Typed targets win; else
// the generic route + payload.
export function toLink(row) {
  if (row.venue_id) return { screen: 'ListingDetail', params: { id: row.venue_id, kind: 'venue' } };
  if (row.event_id) return { screen: 'ListingDetail', params: { id: row.event_id, kind: 'event' } };
  if (row.route) {
    // actorId is for rendering the avatar only; it must not end up in a web address.
    // year: birthday dedupe key; messageId: group-unsend bookkeeping. Neither belongs in a URL.
    const { actorId: _actor, year: _year, messageId: _msg, others: _others, ...params } = row.payload ?? {};
    return { screen: row.route, params };
  }
  return null;
}

// The acting user behind a social notification (liker / sender / follower), pulled
// from the payload so the row can render their avatar. null for system notifications.
export function actorIdFrom(payload) {
  const p = payload ?? {};
  return p.otherUserId ?? p.userId ?? p.follower_id ?? p.actorId ?? null;
}
