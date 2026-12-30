#!/usr/bin/env bash
# Every suite in order, reseeding first: some of them delete accounts on purpose.
cd "$(dirname "$0")/.."; fail=0
for s in ${*:-policies server app-groups app-existing voice calls-access calls-scope calls events harvest journeys audit}; do
  n="${s/:/-}"; node seed.mjs >/dev/null || exit 1
  bash e2e/run.sh "$s" > ".evidence/$n.short" 2>&1 || fail=1
  # A suite that dies halfway has no closing summary: say so, never "0 failed".
  grep -qE '[0-9]+ passed, [0-9]+ failed' ".evidence/$n.txt" || { echo "$s: CRASHED before finishing"; fail=1; }
  echo "$s: $(grep -c '^PASS' ".evidence/$n.txt") passed, $(grep -c '^FAIL' ".evidence/$n.txt") failed"; grep -E '^FAIL|Error:' ".evidence/$n.txt" | head -8
done; exit $fail
