-- Outing invitations: enforce "you can only add people who follow you" in the database.
--
-- Before this, the rule lived only in the app. add_trip_participant (SECURITY DEFINER)
-- let any owner/editor add ANY user id, with any role, including 'owner', and could
-- change an existing member's role through its ON CONFLICT ... DO UPDATE.
--
-- Paths that insert into trip_participants (there is no INSERT RLS policy, so app
-- clients can't insert directly; all of these are SECURITY DEFINER functions):
--   create_group_trip  : caller becomes owner of their new outing        (self)
--   clone_trip         : caller becomes owner of the copy                (self)
--   subscribe_to_trip  : caller joins a PUBLIC outing as viewer          (self)
--   add_trip_participant: an owner/editor adds SOMEONE ELSE              (invite)
--
-- After this migration:
--   * Self-adds are unchanged (each is already gated by its own function).
--   * Adding someone else requires that person to FOLLOW the inviter, and that
--     neither has blocked the other. Enforced by a BEFORE INSERT trigger, so it holds
--     for every present and future insert path, not just this RPC.
--   * add_trip_participant: only the owner may grant 'owner' or change an existing
--     member's role (matching the existing "participants owner update" RLS policy);
--     editors can add followers as editor/viewer only.
--   * The trip_invite notification is an AFTER INSERT trigger, so a rejected invite
--     never creates one (unchanged, now provably only for valid invites).
--   * Inserts with no signed-in user (service role / SQL editor maintenance) are not
--     subject to the follow rule; no app user can reach that context.
--
-- Data: no rows are changed. Every existing participant (9 rows, all owners at the
-- time of writing) is preserved; the trigger only inspects NEW inserts.

-- 1. The rule, at the table ----------------------------------------------------------
create or replace function public.guard_trip_participant_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  -- Server-side maintenance (no end user) and self-joins pass through.
  if v_actor is null or new.user_id = v_actor then
    return new;
  end if;

  -- Already on the outing: this is ON CONFLICT role handling, not a new invitation.
  if exists (select 1 from public.trip_participants p
              where p.trip_id = new.trip_id and p.user_id = new.user_id) then
    return new;
  end if;

  if public.is_blocked(v_actor, new.user_id) then
    raise exception 'You can''t add this person.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.follows f
                  where f.follower_id = new.user_id and f.following_id = v_actor) then
    raise exception 'You can only add people who follow you.' using errcode = '42501';
  end if;

  return new;
end $$;

revoke all on function public.guard_trip_participant_insert() from public, anon, authenticated;

drop trigger if exists trip_participants_guard_insert on public.trip_participants;
create trigger trip_participants_guard_insert
  before insert on public.trip_participants
  for each row execute function public.guard_trip_participant_insert();

-- 1b. Close the way round it: the "participants owner update" policy lets an organiser
--     UPDATE a row, including user_id, which would swap a member for someone who never
--     followed them. A participant row now always stays with its person and outing.
--     Role changes are unaffected. The app never updates these two columns.
create or replace function public.guard_trip_participant_identity() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null
     and (new.user_id is distinct from old.user_id or new.trip_id is distinct from old.trip_id) then
    raise exception 'A participant can''t be changed to someone else.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke all on function public.guard_trip_participant_identity() from public, anon, authenticated;

drop trigger if exists trip_participants_guard_identity on public.trip_participants;
create trigger trip_participants_guard_identity
  before update of user_id, trip_id on public.trip_participants
  for each row execute function public.guard_trip_participant_identity();

-- 2. The invite RPC: roles consistent with the owner-only update policy -------------
create or replace function public.add_trip_participant(p_trip uuid, p_user uuid, p_role text default 'viewer')
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_is_owner boolean := public.trip_role(p_trip) = 'owner';
begin
  if not public.is_trip_editor(p_trip, auth.uid()) then raise exception 'Not allowed.'; end if;
  if p_role not in ('owner', 'editor', 'viewer') then raise exception 'Bad role.'; end if;
  if p_role = 'owner' and not v_is_owner then raise exception 'Only the organiser can do that.'; end if;

  if exists (select 1 from public.trip_participants
              where trip_id = p_trip and user_id = p_user) then
    -- Changing an existing member's role is the owner's call (as in RLS).
    if not v_is_owner then raise exception 'Only the organiser can change roles.'; end if;
    update public.trip_participants set role = p_role
     where trip_id = p_trip and user_id = p_user;
    return;
  end if;

  -- New member: the BEFORE INSERT guard enforces follow + block rules.
  insert into public.trip_participants (trip_id, user_id, role)
  values (p_trip, p_user, p_role);
end $$;
