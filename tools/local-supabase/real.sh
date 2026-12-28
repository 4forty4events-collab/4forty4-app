#!/usr/bin/env bash
# The app as a guest sees it, on the real public catalogue, READ ONLY:  real.sh build | real.sh serve
# Analytics keys are blanked; e2e/real.mjs lets only reads leave the page.
set -euo pipefail; cd "$(dirname "$0")/../.."
if [ "${1:-build}" = build ]; then
  export TEMP="$(cygpath -w "$PWD/tools/local-supabase/.metro-cache-real" 2>/dev/null || echo "$PWD/tools/local-supabase/.metro-cache-real")"; export TMP="$TEMP" TMPDIR="$TEMP"; mkdir -p tools/local-supabase/.metro-cache-real
  POSTHOG_API_KEY= POSTHOG_HOST= EXPO_PUBLIC_POSTHOG_API_KEY= CLOUDFLARE_API_TOKEN= CLOUDFLARE_ACCOUNT_ID= npx expo export --platform web --output-dir dist-local/real
else DIST=dist-local/real PORTS=8083 exec node tools/local-supabase/serve.mjs; fi
