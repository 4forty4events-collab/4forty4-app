#!/usr/bin/env bash
# Build the web app against the LOCAL stack and serve it on two origins, so two people can
# be signed in at once:  http://localhost:8081  and  http://localhost:8082
#   app.sh          build + serve      app.sh build | app.sh serve   one half only
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
. "$HERE/lib.sh"
set -a; . "$HERE/.env.local"; set +a
# Refuse anything but this machine, before building.
[[ "$LOCAL_API_URL" =~ ^http://(127\.0\.0\.1|localhost)(:[0-9]+)?$ ]] || die "LOCAL_API_URL is not local"
[ -n "${LOCAL_ANON_KEY:-}" ] || die "LOCAL_ANON_KEY is empty"
OUT="$HERE/.dist"
if [ "${1:-build}" = build ]; then
  cd "$REPO"; rm -rf "$OUT"
  # Set in the environment, these win over .env. Analytics keys are blanked so synthetic
  # activity can't reach the production analytics project. Local builds keep their own cache
  # (values from other builds can't get in), so only what changed is rebuilt.
  export TEMP="$(cygpath -w "$HERE/.metro-cache" 2>/dev/null || echo "$HERE/.metro-cache")"; export TMP="$TEMP" TMPDIR="$TEMP"; mkdir -p "$HERE/.metro-cache"
  # Throwaway signing keys for closed-app alerts, made here once and never used anywhere else.
  [ -f "$HERE/.push-keys.json" ] || node -e 'const k=require("crypto").generateKeyPairSync("ec",{namedCurve:"P-256"}).privateKey.export({format:"jwk"});const b=(s)=>Buffer.from(s,"base64url");require("fs").writeFileSync(process.argv[1],JSON.stringify({pub:Buffer.concat([Buffer.from([4]),b(k.x),b(k.y)]).toString("base64url"),d:k.d}))' "$(cygpath -w "$HERE/.push-keys.json")"
  export EXPO_PUBLIC_WEB_PUSH_KEY="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).pub' "$(cygpath -w "$HERE/.push-keys.json")")"
  POSTHOG_API_KEY= POSTHOG_HOST= CLOUDFLARE_API_TOKEN= CLOUDFLARE_ACCOUNT_ID= \
  EXPO_PUBLIC_SUPABASE_URL="$LOCAL_API_URL" EXPO_PUBLIC_SUPABASE_ANON_KEY="$LOCAL_ANON_KEY" \
    npx expo export --platform web --output-dir "tools/local-supabase/.dist"
  node scripts/web/link-languages.mjs tools/local-supabase/.dist
fi
# Refuse to serve a bundle that points at a hosted project or misses the local URL.
if grep -rqE 'https?://[a-z0-9.-]+\.supabase\.(co|in)' "$OUT"; then die "bundle contains a hosted Supabase URL"; fi
grep -rqF "$LOCAL_API_URL" "$OUT" || die "bundle does not contain the local URL"
echo "bundle points only at $LOCAL_API_URL"
[ "${1:-}" = build ] && exit 0
exec node "$HERE/serve.mjs"
