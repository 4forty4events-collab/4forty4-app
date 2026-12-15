// Pure ranking for an outing's shortlist. No I/O, unit-tested in logic.test.mjs.
//
// candidates: [{ id, createdAt, proposedBy, ... }]
// votes:      [{ candidateId, userId, value: 1 | -1 }]
// Returns candidates with { yes, no, score, myVote, yesBy, noBy }, best first:
// net score, then more yes votes, then the earlier proposal (stable, no ties flip).
export function rankShortlist(candidates = [], votes = [], me = null) {
  const byCand = new Map();
  for (const v of votes) {
    if (v.value !== 1 && v.value !== -1) continue;
    const list = byCand.get(v.candidateId) ?? [];
    list.push(v);
    byCand.set(v.candidateId, list);
  }
  return candidates
    .map((c) => {
      const vs = byCand.get(c.id) ?? [];
      const yesBy = vs.filter((v) => v.value === 1).map((v) => v.userId);
      const noBy = vs.filter((v) => v.value === -1).map((v) => v.userId);
      const mine = me ? vs.find((v) => v.userId === me) : null;
      return { ...c, yes: yesBy.length, no: noBy.length, score: yesBy.length - noBy.length, myVote: mine ? mine.value : 0, yesBy, noBy };
    })
    .sort((a, b) => (b.score - a.score) || (b.yes - a.yes) || String(a.createdAt).localeCompare(String(b.createdAt)));
}

// "Everyone's in": every participant voted yes. Only claimed when it's literally true.
export function isUnanimous(ranked, participantCount) {
  return participantCount > 1 && ranked.yes === participantCount;
}

// The next vote when tapping a button: tapping your current choice clears it.
export function nextVote(current, tapped) {
  return current === tapped ? 0 : tapped;
}
