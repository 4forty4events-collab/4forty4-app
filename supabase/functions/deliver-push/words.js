// What a closed-app alert says, in the language that browser uses. The text of a private message is never in it: a locked
// phone on a table shows who wrote, not what. Tables come from the app's own words (scripts/web/push-words.mjs).
import { WORDS } from './wordlist.js';
const ENDS = [[' sent you a message request', 'request'], [' sent you a message', 'message'], [' liked your story', 'storyLike'], [' started following you', 'follower'], [' added you to an outing', 'invite'], [' joined your outing', 'joined']];
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
export function say(n, lang) {
  const w = WORDS[lang] ?? WORDS.en; const p = n.payload ?? {}; const title = String(n.title ?? '').slice(0, 120); const quiet = { title, body: w.newMessage };
  if (n.type === 'group_message') return quiet;
  if (n.type === 'trip_message') return { title, body: w.tripMsg };
  if (n.type === 'call_missed') return { title: fill(w.missedFrom, { name: title }), body: String(n.body ?? '').slice(0, 120) };
  if (n.type === 'event_change' && w[`ev_${p.change}`] && p.event) return { title: fill(w[`ev_${p.change}`], { e: p.event }), body: '' };
  const end = ENDS.find(([e]) => title.endsWith(e)); const personal = n.type === 'message' || n.type === 'message_request' || end?.[1] === 'message' || end?.[1] === 'request';
  if (end) return { title: fill(w[end[1]], { name: title.slice(0, -end[0].length) }), body: personal || end[1] === 'follower' ? '' : String(n.body ?? '').slice(0, 120) };
  return { title, body: personal ? '' : String(n.body ?? '').slice(0, 160) };
}
