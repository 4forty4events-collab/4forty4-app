#!/usr/bin/env bash
# Run one browser suite with evidence:  bash e2e/run.sh calls   (from tools/local-supabase)
cd "$(dirname "$0")/.."
: "${PW_DIR:=$(dirname "$(dirname "$(ls -d "$LOCALAPPDATA"/npm-cache/_npx/*/node_modules/playwright-core 2>/dev/null | head -1)")")}"
export PW_DIR MEDIA=1
node "e2e/$1.mjs" > ".evidence/$1.txt" 2>&1; code=$?
grep -v '^PASS' ".evidence/$1.txt"; exit $code
