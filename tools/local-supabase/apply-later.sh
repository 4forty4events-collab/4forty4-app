#!/usr/bin/env bash
# Applies the migrations that come AFTER the group milestone, to the LOCAL container only.
# Kept apart from setup.sh so the group results are for the group migration alone.
#   bash tools/local-supabase/apply-later.sh        # event status + everything newer than groups
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"; . "$HERE/lib.sh"; assert_local
sql -c "create table if not exists supabase_migrations.local_later (name text primary key)"
for f in "$REPO"/supabase/migrations/*.sql; do
  n="$(basename "$f")"
  [ "$n" = 20261225170000_event_status.sql ] || [[ "$n" > 20261225180000_group_conversations.sql ]] || continue
  [ "$(sql -tAc "select count(*) from supabase_migrations.local_later where name='$n'")" = 0 ] || { echo "already: $n"; continue; }
  sql < "$f" >"$HERE/.last_error" 2>&1 || { grep -v NOTICE "$HERE/.last_error" >&2; die "failed: $n"; }
  sql -c "insert into supabase_migrations.local_later values ('$n')"; echo "applied locally: $n"
done
sql -c "notify pgrst, 'reload schema'"
