-- Direct messages: share a place or event, live delivery, unsend, and a column-level fix.
--
-- 1. SECURITY FIX. The "dm recipient update" policy only checked recipient_id = auth.uid(), and
--    authenticated held UPDATE on every column, so a recipient could rewrite a message's body,
--    sender_id or created_at (e.g. forge a message "from" someone else into their own inbox).
--    Marking read is the only update the app makes: UPDATE is now granted on read_at alone.
--    INSERT is narrowed the same way, so a sender can't backdate created_at or pre-set read_at.
--    anon loses all write grants (RLS already refused it; now the grant does too). TRUNCATE, which
--    ignores RLS, is revoked from both roles (PostgREST can't issue it, but nothing needs it).
-- 2. venue_id / event_id: a message can carry a place or event from the catalogue. They are NOT
--    conversation context: enforce_explorer_chat still only treats post_id/story_id as an opener,
--    so sharing a place can't be used to cold-message a stranger.
-- 3. The sender may delete (unsend) their own message. Hard delete: nothing of it is kept.
--    (authenticated already held DELETE; with no delete policy RLS refused every delete.)
-- 4. direct_messages joins supabase_realtime. Realtime applies the SELECT policy, so each client
--    only receives rows of its own conversations.
-- Rollback: supabase/rollbacks/20261225130000_dm_share_realtime.sql

alter table public.direct_messages add column if not exists venue_id uuid references public.venues(id) on delete set null;
alter table public.direct_messages add column if not exists event_id uuid references public.events(id) on delete set null;

revoke insert, update, delete, truncate on public.direct_messages from anon;
revoke insert, update, truncate on public.direct_messages from authenticated;
grant insert (sender_id, recipient_id, body, story_id, post_id, venue_id, event_id) on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;
grant select on public.direct_messages to authenticated;

drop policy if exists "dm sender delete" on public.direct_messages;
create policy "dm sender delete" on public.direct_messages
  for delete using (auth.uid() = sender_id);

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages') then
    alter publication supabase_realtime add table public.direct_messages;
  end if;
end $$;
