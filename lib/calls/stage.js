// What the call screen may say, worked out from facts, never from "I got in".
//   phase    mic | joining | in | failed   how far I am
//   status   ringing | active              the call, in the database
//   joined   other people the database has in the call;  others: other people really in the room
//   heard    sound from someone else is arriving now;     ever: it has, at least once
//   shaky    my own connection is being repaired
// -> starting | ringing | answering | connecting | live | alone | reconnecting | failed
export function stageOf({ phase, answering, kind, mine, status, joined, others, heard, ever, shaky }) {
  if (phase === 'failed') return 'failed';
  if (phase === 'mic') return answering ? 'answering' : 'starting';
  if (shaky) return ever ? 'reconnecting' : 'connecting';
  if (mine && status === 'ringing' && !others) return 'ringing';
  if (phase === 'joining') return ever ? 'reconnecting' : 'connecting';
  if (heard) return 'live';
  if (kind !== 'direct' && !others && !joined) return 'alone';
  return ever ? 'reconnecting' : 'connecting';
}
