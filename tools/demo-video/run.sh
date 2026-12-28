#!/usr/bin/env bash
# Makes the videos:  run.sh tour [scenes] | run.sh promo | run.sh papers   (needs real.sh serve on :8083; app.sh serve and
# services.mjs for the two scenes with example accounts). Output in dist-local/videos, never committed.
set -euo pipefail; cd "$(dirname "$0")/../.."
export PW_DIR="${PW_DIR:-$(dirname "$(dirname "$(ls -d "$LOCALAPPDATA"/npm-cache/_npx/*/node_modules/playwright-core | head -1)")")}"
node "tools/demo-video/$1.mjs" "${@:2}"
