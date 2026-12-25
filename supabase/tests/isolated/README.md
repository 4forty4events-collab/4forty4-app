# Isolated migration tests

Tests prepared migrations against an in-process Postgres 17 (PGlite) — never against the
Supabase project. Nothing here connects to the network or to production.

`scaffold.sql` recreates, with no production data, the objects the migrations depend on:
auth.uid() via a request claim, the anon/authenticated roles, and the production shapes
and RLS policies of profiles, user_blocks, follows, direct_messages (+ its notify
trigger), trip_participants, trip_messages, notifications (+ type rule) and events (+ the
source_url/start_time unique index). Copied from production's catalog on 25 Dec 2026.

    npm i --no-save @electric-sql/pglite@0.3
    node supabase/tests/isolated/run.mjs .

`MIG_GR=<file>` / `RB_GR=<file>` swap in another group migration / rollback (used to
prove the tests catch the NULL-role hole in the first draft).

Covered: event-status migration + rollback; the Nboujiw SQL + its rollback; the group
conversations migration + rollback, with signed-in users switched per statement
(`set role authenticated` + `request.jwt.claim.sub`) so RLS applies exactly as through
PostgREST.

Not covered (needs a real Supabase stack): Realtime delivery per subscriber, PostgREST
column-grant errors as the client sees them, and the app screens.
