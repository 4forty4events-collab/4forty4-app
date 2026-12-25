#!/usr/bin/env bash
# Builds the web app against the LOCAL stack and serves it on :8081 (and :8082 as a second
# origin, so two accounts can be signed in side by side). Production keys are not used.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
set -a; . "$HERE/.env.local"; set +a
cd "$REPO"
rm -rf dist-local
EXPO_PUBLIC_SUPABASE_URL="$LOCAL_API_URL" EXPO_PUBLIC_SUPABASE_ANON_KEY="$LOCAL_ANON_KEY" npx expo export --platform web --output-dir dist-local
npx --yes serve -s dist-local -l 8081 & npx --yes serve -s dist-local -l 8082 & wait
