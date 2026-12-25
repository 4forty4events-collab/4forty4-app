#!/usr/bin/env bash
# Local Supabase for RC2 group-conversation testing. Makes NO connection to production:
# the schema is built from the repo (schema/00_base.sql + supabase/migrations/).
#   bash tools/local-supabase/setup.sh          # start + schema + group migration + seed
#   bash tools/local-supabase/setup.sh --reset  # throw the LOCAL database away first
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
. "$HERE/lib.sh"
cd "$HERE"
assert_local

GROUPS_MIG=20261225180000_group_conversations.sql   # the migration under test, applied last
SKIP="20261225170000_event_status.sql"              # deliberately NOT applied
# Anything newer than the group migration is a later milestone: apply-later.sh, never here.

if [ "${1:-}" = "--reset" ]; then npx --yes supabase stop --no-backup; rm -f .accounts.json .env.local; fi
docker ps --format '{{.Names}}' | grep -qx "$DB" || npx --yes supabase start >/dev/null
echo "target: container $DB, server $(sql -tAc 'show server_version')"

if [ "$(sql -tAc "select to_regclass('public.venues') is not null")" != "t" ]; then
  # Hosted projects of this age expose new public objects to the API roles by default; the
  # migrations are written against that (they revoke). It is also the stricter test.
  sql -c "alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
          alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
          alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
          create extension if not exists pg_cron;
          -- one migration records itself; this is the LOCAL container's own history table
          create schema if not exists supabase_migrations;
          create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);"
  sql < schema/00_base.sql
  for f in "$REPO"/supabase/migrations/*.sql; do
    n="$(basename "$f")"
    [ "$n" = "$GROUPS_MIG" ] && continue
    [[ "$n" > "$GROUPS_MIG" ]] && { echo "skipped (later milestone): $n"; continue; }
    case " $SKIP " in *" $n "*) echo "skipped: $n"; continue;; esac
    sql < "$f" >/dev/null 2>"$HERE/.last_error" || { echo "FAILED: $n" >&2; cat "$HERE/.last_error" >&2; exit 1; }
  done
  # Lives on auth.users, so no migration in the repo creates it.
  sql -c "drop trigger if exists on_auth_user_created on auth.users;
          create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();"
  echo "schema built from the repo"
fi
if [ "$(sql -tAc "select to_regclass('public.group_chats') is not null")" != "t" ]; then
  sql < "$REPO/supabase/migrations/$GROUPS_MIG"; echo "applied locally: $GROUPS_MIG"
fi
[ "$(sql -tAc "select count(*) from information_schema.columns where table_schema='public' and table_name='events' and column_name='last_verified_at'")" = "0" ] || die "the event-status migration is present"
sql -c "notify pgrst, 'reload schema'"
node seed.mjs
echo "Local stack ready. Start the app with:  bash tools/local-supabase/app.sh"
