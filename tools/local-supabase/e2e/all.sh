#!/usr/bin/env bash
# Every suite in order, reseeding first: some of them delete accounts on purpose.
cd "$(dirname "$0")/.."; fail=0
for s in ${*:-policies server app-groups app-existing voice calls-access calls-scope calls events harvest journeys audit}; do
  node seed.mjs >/dev/null || exit 1
  bash e2e/run.sh "$s" > ".evidence/$s.short" 2>&1 || fail=1
  echo "$s: $(grep -c '^PASS' ".evidence/$s.txt") passed, $(grep -c '^FAIL' ".evidence/$s.txt") failed"; grep -E '^FAIL|Error:' ".evidence/$s.txt" | head -8
done; exit $fail
