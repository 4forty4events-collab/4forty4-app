// What is between two people, as the server words it (shared_context_label), in the reader's language.
const KINDS = [[/^You were both on (.+)$/, 'both'], [/^You have both been to (.+)$/, 'been'], [/^You both reviewed (.+)$/, 'reviewed']];

// `mine`: the reader is the one who would write (the server's label is written for the receiver).
export function contextText(label, t, mine = false) {
  if (!label) return null;
  for (const [re, key] of KINDS) { const m = re.exec(label); if (m) return t(`pp.ctx_${key}`, { x: m[1] }); }
  return label === 'They follow you' ? t(mine ? 'pp.ctx_iFollow' : 'pp.ctx_follow') : label;
}

// Following someone is not something shared: anyone can do it, so it opens no conversation.
export const canMessage = (perm) => perm?.state === 'allowed' || (perm?.state === 'request' && !!perm.context && perm.context !== 'They follow you');
