-- Three questions anyone could put to the database with the public key and somebody's id:
--  1. the Passport of a person whose profile is private (explorer_passport, explorer_credits; the app asks
--     explorer_passport_visible, which respects the profile);
--  2. whether one person restricted another (is_restricted_by), which the app promises never to tell;
--  3. who may edit an outing (can_edit_trip).
-- Everything in the database that uses them runs as the owner and keeps working. The one exception is the
-- comment rule, which runs for every reader: it gets its own copy in a schema the API does not serve.
begin;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
create or replace function private.is_restricted_by(p_owner uuid, p_other uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$ select public.is_restricted_by(p_owner, p_other) $$;
revoke all on function private.is_restricted_by(uuid, uuid) from public;
grant execute on function private.is_restricted_by(uuid, uuid) to anon, authenticated, service_role;
alter policy "post_comments readable" on public.post_comments using (
  auth.uid() is not null
  and not (user_id = any (public.blocked_user_ids()))
  and (
    auth.uid() = user_id
    or not private.is_restricted_by((select p.user_id from public.posts p where p.id = post_comments.post_id), post_comments.user_id)
    or auth.uid() = (select p.user_id from public.posts p where p.id = post_comments.post_id)
  )
);
revoke all on function public.is_restricted_by(uuid, uuid), public.explorer_passport(uuid), public.explorer_credits(uuid), public.can_edit_trip(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_restricted_by(uuid, uuid), public.explorer_passport(uuid), public.explorer_credits(uuid), public.can_edit_trip(uuid, uuid) to service_role;
commit;
