#!/usr/bin/env bash
# Local Supabase for RC2 group-conversation testing. Never writes to production.
#   bash tools/local-supabase/setup.sh          # start + schema + group migration + seed
#   bash tools/local-supabase/setup.sh --reset  # throw the local database away first
# Needs: Docker Desktop running (WSL2 backend), the Supabase CLI logged in (it is).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
cd "$HERE"
DB=supabase_db_purday-local
sql() { docker exec -i "$DB" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }

[ "${1:-}" = "--reset" ] && npx --yes supabase stop --no-backup || true
npx --yes supabase start

# 1. Production's public schema — STRUCTURE ONLY (pg_dump -s via the CLI's linked project).
#    Read-only against production; no rows, so no user data comes down.
if [ ! -s .prod_schema.sql ]; then
  (cd "$REPO" && npx --yes supabase db dump --linked -s public -f "$HERE/.prod_schema.sql")
fi
if [ "$(sql -tAc "select to_regclass('public.venues') is not null")" != "t" ]; then
  sql -c "create extension if not exists postgis with schema public; create extension if not exists pg_trgm with schema public; create extension if not exists unaccent with schema public;"
  sql < .prod_schema.sql
  # objects outside public that the app relies on
  sql <<'SQL'
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
do $$ declare t text; begin
  foreach t in array array['events','collaborative_trips','trip_participants','trip_items','trip_messages','premium_drops',
    'direct_messages','trip_presence','trip_item_alternatives','trip_message_reactions','trip_chat_reads','trip_expenses',
    'trip_candidates','trip_candidate_votes'] loop
    if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop; end $$;
SQL
fi

# 2. The migration under test (event status is deliberately NOT applied here).
if [ "$(sql -tAc "select to_regclass('public.group_chats') is not null")" != "t" ]; then
  sql < "$REPO/supabase/migrations/20261225180000_group_conversations.sql"
fi

# 3. Synthetic accounts + relationships, and an .env.local pointing the app at this stack.
node "$HERE/seed.mjs"
echo "Local stack ready. Start the app with:  bash tools/local-supabase/app.sh"
