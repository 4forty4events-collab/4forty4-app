#!/usr/bin/env bash
# Suites side by side: only ones that don't share people's data.  bash e2e/par.sh keyboard:ios-a keyboard:ios-b
cd "$(dirname "$0")/.."
for s in "$@"; do (f=".evidence/${s/:/-}.txt"; bash e2e/run.sh "$s" >/dev/null 2>&1; echo "== $s exit $? pass $(grep -c ^PASS "$f")"; grep -E '^FAIL|Error|passed,' "$f" | cut -c1-420) & done; wait
