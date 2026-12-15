-- "You were added to an outing" notifications.
--
-- When someone adds you to an outing (add_trip_participant), you get one in-app
-- notification naming who added you and which outing, which opens that outing. The
-- existing push pipeline (deliver-push, pushed_at) sends the same row to devices that
-- registered for push; nothing push-specific is needed here.
--
-- Rules, all enforced in the database:
--   * Only real invitations notify: adding yourself (creating, cloning, joining an
--     outing) does not, and neither does a role change (that is an UPDATE).
--   * No notification between people who have blocked each other (either direction).
--   * Respects a new per-user preference, notify_outings (default ON; a user with no
--     settings row yet gets the default rather than silence).
--   * No duplicates: while an unread invite for the same outing exists, no second one.
--   * No access, no notification: leaving or being removed from an outing (or the
--     outing being deleted) deletes your invite notifications for it, so nothing
--     points you at an outing you can no longer open, and an unsent push is not sent.
--
-- Idempotent: safe to run more than once.

-- 1. Preference ---------------------------------------------------------------------
alter table public.user_settings
  add column if not exists notify_outings boolean not null default true;

-- 2. Notification type ------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite'
]::text[]));

-- 3. Create on invite -------------------------------------------------------------
create or replace function public.notify_trip_invite() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_name  text;
  v_title text;
  v_market text;
begin
  -- Someone else must have added this person (self-adds: create/clone/join).
  if v_actor is null or v_actor = new.user_id then return null; end if;
  if public.is_blocked(v_actor, new.user_id) then return null; end if;
  if not coalesce((select s.notify_outings from public.user_settings s where s.user_id = new.user_id), true) then
    return null;
  end if;
  if exists (
    select 1 from public.notifications n
    where n.user_id = new.user_id and n.type = 'trip_invite' and n.read_at is null
      and n.payload->>'tripId' = new.trip_id::text
  ) then
    return null;
  end if;

  select coalesce(nullif(btrim(p.full_name), ''), 'Someone') into v_name
    from public.public_profiles p where p.id = v_actor;
  select nullif(btrim(t.title), ''), t.market into v_title, v_market
    from public.collaborative_trips t where t.id = new.trip_id;

  insert into public.notifications (user_id, type, title, body, route, payload, market)
  values (
    new.user_id, 'trip_invite',
    coalesce(v_name, 'Someone') || ' added you to an outing',
    coalesce(v_title, 'An outing'),
    'TripWorkspace',
    jsonb_build_object('tripId', new.trip_id, 'title', v_title, 'myRole', new.role, 'actorId', v_actor),
    v_market
  );
  return null;
end $$;

drop trigger if exists trip_participants_notify_invite on public.trip_participants;
create trigger trip_participants_notify_invite
  after insert on public.trip_participants
  for each row execute function public.notify_trip_invite();

-- 4. Remove on loss of access -----------------------------------------------------
create or replace function public.clear_trip_invite_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.notifications n
  where n.user_id = old.user_id and n.type = 'trip_invite'
    and n.payload->>'tripId' = old.trip_id::text;
  return null;
end $$;

drop trigger if exists trip_participants_clear_invite on public.trip_participants;
create trigger trip_participants_clear_invite
  after delete on public.trip_participants
  for each row execute function public.clear_trip_invite_notifications();

-- Trigger functions are not callable directly.
revoke execute on function public.notify_trip_invite() from public, anon, authenticated;
revoke execute on function public.clear_trip_invite_notifications() from public, anon, authenticated;
