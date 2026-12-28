// Error text in the reader's language.
//
// Errors the app raises itself carry `i18nKey` (+ optional `i18nArgs`). Errors from the
// network or the database are matched by what they are: a dropped connection, or a
// message the database raises on purpose (e.g. the outing-invite rule). Anything else
// is shown as the server worded it, rather than hidden behind a vague "Something went
// wrong": the specific text is more useful to the person and to support.
const KNOWN = [
  [/JOIN_GONE/, 'join.goneB'],
  [/JOIN_OVER/, 'join.overT'],
  [/JOIN_FULL/, 'join.fullT'],
  [/JOIN_EXPIRED/, 'join.expiredB'],
  [/JOIN_RATE/, 'join.rate'],
  [/TOO_FAST/, 'err.tooFast'],
  [/EDIT_LATE/, 'chat.editLate'],
  [/EDIT_NO/, 'chat.editNo'],
  [/outing not available/, 'chat.outingNo'],
  [/photo not available/, 'chat.photoFail'],
  [/only add people you already know/i, 'err.knownOnly'],
  [/too many messages/i, 'err.tooFast'],
  [/at most 32 people/i, 'err.groupFull'],
  [/failed to fetch|network request failed|networkerror|load failed|fetch failed/i, 'err.network'],
  [/only add people who follow you/i, 'err.followOnly'],
  [/can.t add this person/i, 'err.blockedAdd'],
  [/only the organiser can/i, 'err.ownerOnly'],
  [/not allowed|permission denied|row-level security/i, 'err.notAllowed'],
  [/trip not available to clone/i, 'err.cloneUnavailable'],
];

export function appError(i18nKey, fallback, extra) {
  const e = new Error(fallback);
  e.i18nKey = i18nKey;
  if (extra) Object.assign(e, extra);
  return e;
}

export function errorText(e, t) {
  if (!e) return '';
  if (e.i18nKey && typeof t === 'function') return t(e.i18nKey, e.i18nArgs);
  const msg = String(e?.message ?? e);
  if (typeof t === 'function') {
    for (const [re, key] of KNOWN) if (re.test(msg)) return t(key);
  }
  return msg;
}
