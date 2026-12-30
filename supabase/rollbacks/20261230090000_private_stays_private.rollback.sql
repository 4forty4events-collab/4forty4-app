-- Puts the rights and the comment rule back as they were on 30 December 2026. This reopens what the migration closes.
begin;
grant execute on function public.is_restricted_by(uuid, uuid), public.explorer_passport(uuid), public.explorer_credits(uuid), public.can_edit_trip(uuid, uuid) to public, anon, authenticated;
alter policy "post_comments readable" on public.post_comments using (
  auth.uid() is not null
  and not (user_id = any (public.blocked_user_ids()))
  and (
    auth.uid() = user_id
    or not public.is_restricted_by((select p.user_id from public.posts p where p.id = post_comments.post_id), post_comments.user_id)
    or auth.uid() = (select p.user_id from public.posts p where p.id = post_comments.post_id)
  )
);
drop function if exists private.is_restricted_by(uuid, uuid);
drop schema if exists private;
commit;
