# Shared guards. Every database command in this folder goes through sql(), which runs psql
# INSIDE the local container over its own socket: there is no host, URL or password that
# could name another server.
DB=supabase_db_purday-local
# A dummy token, so the CLI cannot authenticate to any hosted project even though this
# machine is logged in. `start`, `stop` and `status` need none.
export SUPABASE_ACCESS_TOKEN="sbp_$(printf %040d 0)"
unset SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID SUPABASE_DB_URL DATABASE_URL PGHOST PGHOSTADDR PGSERVICE PGPASSWORD DOCKER_HOST DOCKER_CONTEXT
die() { echo "refusing: $*" >&2; exit 1; }
sql() { docker exec -i "$DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
assert_local() {
  local ep; ep="$(docker context inspect --format '{{.Endpoints.docker.Host}}')"
  case "$ep" in npipe://*|unix://*) ;; *) die "Docker endpoint is not on this machine ($ep)";; esac
  [ ! -e "$HERE/supabase/.temp/project-ref" ] || die "this workdir is linked to a hosted project"
  if grep -nE '(supabase|npx).*(--linked|--db-url|db push|db dump|migration (up|repair)|functions deploy)' "$HERE"/*.sh "$HERE"/*.mjs | grep -v 'grep -nE'; then die "a script here uses a hosted-project command"; fi
}
