-- NOT APPLIED. Prepared for review (25 Dec 2026).
--
-- Group conversations outside outings. Outing chat (trip_messages) is unchanged.
--
-- Rules:
--   * Every write goes through a SECURITY DEFINER RPC or a sender-only insert policy;
--     clients never insert/update/delete group_members directly.
--   * You can only add people you already have a relationship with: you follow each other
--     in either direction, you already have a direct conversation, or you share an outing.
--     Never strangers, never someone who blocked you or whom you blocked.
--   * Membership is the only key to a group's rows (RLS via is_group_member()).
--   * A blocked person's messages are hidden from the blocker (RLS), as in 1:1 chat.
--   * A group always has exactly one owner while it has members. However the owner goes
--     (leaves, is removed, or deletes their account), a trigger hands ownership to the
--     longest-standing admin, else the longest-standing member. The owner can also hand it
--     over deliberately (transfer_group_ownership). Last member gone -> the group and its
--     messages are deleted. Deleting the creator's account never deletes the group.
--   * Max 32 members; 30 messages per minute per sender.
--   * One unread "group_message" notification per group per person (updated, not stacked);
--     muted members get none.
--
-- Rollback (in order):
--   drop table if exists public.group_messages, public.group_members, public.group_chats cascade;
--   drop function if exists public.is_group_member(uuid), public.can_add_to_group(uuid, uuid),
--     public.create_group(text, uuid[]), public.add_group_members(uuid, uuid[]),
--     public.remove_group_member(uuid, uuid), public.leave_group(uuid),
--     public.rename_group(uuid, text), public.set_group_role(uuid, uuid, text),
--     public.mark_group_read(uuid), public.set_group_muted(uuid, boolean),
--     public.notify_group_message(), public.unnotify_group_message(), public.group_message_rate(),
--     public.group_member_departed(), public.transfer_group_ownership(uuid, uuid);
--   Full script: supabase/rollbacks/20261225180000_group_conversations.rollback.sql
--   then restore notifications_type_check without 'group_message', 'group_added'.

create table if not exists public.group_chats (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- set null, not cascade: the creator deleting their account must not delete everyone's group
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);

create table if not exists public.group_members (
  group_id uuid not null references public.group_chats(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  added_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on public.group_members (user_id);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.group_chats(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  venue_id uuid references public.venues(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists group_messages_group_idx on public.group_messages (group_id, created_at desc);

-- Membership check used by every policy. SECURITY DEFINER so a policy on group_members
-- does not recurse into its own RLS (same pattern as trip participants).
create or replace function public.is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid());
$$;

-- Who the caller may add: an existing relationship and no block either way.
create or replace function public.can_add_to_group(p_actor uuid, p_target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_actor <> p_target
     and not public.is_blocked(p_actor, p_target)
     and (
       exists (select 1 from public.follows f
                where (f.follower_id = p_actor and f.following_id = p_target)
                   or (f.follower_id = p_target and f.following_id = p_actor))
       or exists (select 1 from public.direct_messages d
                   where (d.sender_id = p_actor and d.recipient_id = p_target)
                      or (d.sender_id = p_target and d.recipient_id = p_actor))
       or exists (select 1 from public.trip_participants a
                    join public.trip_participants b on b.trip_id = a.trip_id
                   where a.user_id = p_actor and b.user_id = p_target)
     );
$$;

alter table public.group_chats enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;

drop policy if exists "group read" on public.group_chats;
create policy "group read" on public.group_chats for select using (public.is_group_member(id));

drop policy if exists "group members read" on public.group_members;
create policy "group members read" on public.group_members for select using (public.is_group_member(group_id));

drop policy if exists "group messages read" on public.group_messages;
create policy "group messages read" on public.group_messages for select
  -- blocked_user_ids(), not is_blocked(): a policy runs as the reader, who may not execute
  -- is_blocked() since 20260903120000_grant_hardening. Same form as direct_messages.
  using (public.is_group_member(group_id) and not (sender_id = any (public.blocked_user_ids())));

drop policy if exists "group messages send" on public.group_messages;
create policy "group messages send" on public.group_messages for insert
  with check (sender_id = auth.uid() and public.is_group_member(group_id));

drop policy if exists "group messages unsend own" on public.group_messages;
create policy "group messages unsend own" on public.group_messages for delete
  using (sender_id = auth.uid());

-- Start from nothing: hosted projects grant ALL on new tables to the API roles, and a
-- column-level INSERT means little while the table-level one is still there (a member could
-- set created_at and backdate a message).
revoke all on public.group_chats, public.group_members, public.group_messages from anon, authenticated;
grant select on public.group_chats, public.group_members, public.group_messages to authenticated;
-- Signed-out SELECT on messages is granted and RLS returns nothing, like direct_messages.
-- Without the grant, Realtime sends a signed-out listener an empty event for every message
-- posted anywhere, which tells them when groups are active.
grant select on public.group_messages to anon;
grant insert (group_id, sender_id, body, venue_id, event_id), delete on public.group_messages to authenticated;

-- ---- RPCs -----------------------------------------------------------------------------

create or replace function public.create_group(p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_id uuid; v_uid uuid; v_n int := 0;
begin
  if v_me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v_me is not null and not exists (select 1 from unnest(p_members) x where x <> v_me) then raise exception 'add at least one person' using errcode = '22023'; end if;
  if array_length(p_members, 1) > 31 then raise exception 'a group holds at most 32 people' using errcode = '22023'; end if;
  insert into public.group_chats (name, created_by) values (btrim(p_name), v_me) returning id into v_id;
  insert into public.group_members (group_id, user_id, role, added_by) values (v_id, v_me, 'owner', v_me);
  foreach v_uid in array (select array_agg(distinct x) from unnest(p_members) x where x <> v_me) loop
    if not public.can_add_to_group(v_me, v_uid) then
      raise exception 'you can only add people you already know on Purday' using errcode = '42501';
    end if;
    insert into public.group_members (group_id, user_id, added_by) values (v_id, v_uid, v_me);
    insert into public.notifications (user_id, type, title, route, payload)
      select v_uid, 'group_added', coalesce(p.full_name, 'Someone') || ' added you to ' || btrim(p_name),
             'GroupThread', jsonb_build_object('groupId', v_id, 'name', btrim(p_name), 'actorId', v_me)
        from public.public_profiles p where p.id = v_me;
    v_n := v_n + 1;
  end loop;
  return v_id;
end $$;

create or replace function public.add_group_members(p_group uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_role text; v_uid uuid; v_count int; v_name text;
begin
  select role into v_role from public.group_members where group_id = p_group and user_id = v_me;
  -- NULL-safe: a non-member has no role, and `NULL not in (...)` would not raise.
  if v_role is null or v_role not in ('owner', 'admin') then raise exception 'only the group''s admins can add people' using errcode = '42501'; end if;
  select count(*) into v_count from public.group_members where group_id = p_group;
  if v_count + coalesce(array_length(p_members, 1), 0) > 32 then raise exception 'a group holds at most 32 people' using errcode = '22023'; end if;
  select name into v_name from public.group_chats where id = p_group;
  foreach v_uid in array (select array_agg(distinct x) from unnest(p_members) x) loop
    if exists (select 1 from public.group_members where group_id = p_group and user_id = v_uid) then continue; end if;
    if not public.can_add_to_group(v_me, v_uid) then
      raise exception 'you can only add people you already know on Purday' using errcode = '42501';
    end if;
    insert into public.group_members (group_id, user_id, added_by) values (p_group, v_uid, v_me);
    insert into public.notifications (user_id, type, title, route, payload)
      select v_uid, 'group_added', coalesce(p.full_name, 'Someone') || ' added you to ' || v_name,
             'GroupThread', jsonb_build_object('groupId', p_group, 'name', v_name, 'actorId', v_me)
        from public.public_profiles p where p.id = v_me;
  end loop;
end $$;

-- Leaving is always allowed. The group_member_departed trigger passes ownership on and
-- deletes the group when the last person is out.
create or replace function public.leave_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_role text;
begin
  delete from public.group_members where group_id = p_group and user_id = v_me returning role into v_role;
  if v_role is null then return; end if;
  delete from public.notifications where user_id = v_me and type in ('group_message', 'group_added') and payload->>'groupId' = p_group::text;
end $$;

-- Deliberate hand-over: the owner picks a current member; the old owner becomes an admin.
create or replace function public.transfer_group_ownership(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = v_me and role = 'owner') then
    raise exception 'only the owner can hand the group over' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_me or not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user) then
    raise exception 'pick someone in the group' using errcode = '22023';
  end if;
  update public.group_members set role = 'admin' where group_id = p_group and user_id = v_me;
  update public.group_members set role = 'owner' where group_id = p_group and user_id = p_user;
end $$;

-- Admins remove members; nobody removes the owner; removing yourself is leaving.
create or replace function public.remove_group_member(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_role text; v_target text;
begin
  if p_user = v_me then perform public.leave_group(p_group); return; end if;
  select role into v_role from public.group_members where group_id = p_group and user_id = v_me;
  select role into v_target from public.group_members where group_id = p_group and user_id = p_user;
  -- NULL-safe: a non-member caller (v_role NULL) or a non-member target (v_target NULL) is refused.
  if v_role is null or v_target is null or v_role not in ('owner', 'admin') or v_target = 'owner'
     or (v_role = 'admin' and v_target = 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  delete from public.notifications where user_id = p_user and type in ('group_message', 'group_added') and payload->>'groupId' = p_group::text;
end $$;

create or replace function public.set_group_role(p_group uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_role not in ('admin', 'member') then raise exception 'bad role' using errcode = '22023'; end if;
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role = 'owner') then
    raise exception 'only the owner changes roles' using errcode = '42501';
  end if;
  update public.group_members set role = p_role where group_id = p_group and user_id = p_user and role <> 'owner';
end $$;

create or replace function public.rename_group(p_group uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid() and role in ('owner', 'admin')) then
    raise exception 'only the group''s admins can rename it' using errcode = '42501';
  end if;
  update public.group_chats set name = btrim(p_name) where id = p_group;
end $$;

create or replace function public.mark_group_read(p_group uuid)
returns void language sql security definer set search_path = public as $$
  update public.group_members set last_read_at = now() where group_id = p_group and user_id = auth.uid();
  update public.notifications set read_at = now()
   where user_id = auth.uid() and type = 'group_message' and read_at is null and payload->>'groupId' = p_group::text;
$$;

create or replace function public.set_group_muted(p_group uuid, p_muted boolean)
returns void language sql security definer set search_path = public as $$
  update public.group_members set muted = p_muted where group_id = p_group and user_id = auth.uid();
$$;

grant execute on function public.is_group_member(uuid), public.create_group(text, uuid[]),
  public.transfer_group_ownership(uuid, uuid),
  public.add_group_members(uuid, uuid[]), public.leave_group(uuid), public.remove_group_member(uuid, uuid),
  public.set_group_role(uuid, uuid, text), public.rename_group(uuid, text), public.mark_group_read(uuid),
  public.set_group_muted(uuid, boolean) to authenticated;
revoke execute on function public.can_add_to_group(uuid, uuid) from public, anon, authenticated;
-- Each of these checks the caller itself; signed-out visitors have no use for them at all.
-- Not is_group_member: row policies call it, and Realtime evaluates policies as each subscriber's
-- role. A permission error there stops live delivery for everyone, not just that subscriber.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('create_group','add_group_members','remove_group_member','set_group_role','rename_group','leave_group','transfer_group_ownership',
     'mark_group_read','set_group_muted','create_group_trip')
  loop execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;

-- ---- triggers -------------------------------------------------------------------------

create or replace function public.group_message_rate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.group_messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'too many messages, slow down' using errcode = '42901';
  end if;
  return new;
end $$;
drop trigger if exists trg_group_message_rate on public.group_messages;
create trigger trg_group_message_rate before insert on public.group_messages
  for each row execute function public.group_message_rate();

-- One unread notification per group per person: refreshed, never stacked. Muted members
-- and anyone who blocked the sender get nothing.
create or replace function public.notify_group_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_sender text; v_group text;
begin
  update public.group_chats set last_message_at = new.created_at where id = new.group_id returning name into v_group;
  select coalesce(full_name, 'Someone') into v_sender from public.public_profiles where id = new.sender_id;
  update public.notifications n set title = v_group, body = v_sender || ': ' || left(new.body, 100), created_at = now(),
         payload = jsonb_build_object('groupId', new.group_id, 'name', v_group, 'actorId', new.sender_id, 'messageId', new.id)
    from public.group_members m
   where m.group_id = new.group_id and m.user_id = n.user_id and m.user_id <> new.sender_id and not m.muted
     and not public.is_blocked(m.user_id, new.sender_id)
     and n.type = 'group_message' and n.read_at is null and n.payload->>'groupId' = new.group_id::text;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select m.user_id, 'group_message', v_group, v_sender || ': ' || left(new.body, 100), 'GroupThread',
         jsonb_build_object('groupId', new.group_id, 'name', v_group, 'actorId', new.sender_id, 'messageId', new.id)
    from public.group_members m
   where m.group_id = new.group_id and m.user_id <> new.sender_id and not m.muted
     and not public.is_blocked(m.user_id, new.sender_id)
     and not exists (select 1 from public.notifications n where n.user_id = m.user_id and n.type = 'group_message'
                      and n.read_at is null and n.payload->>'groupId' = new.group_id::text);
  return null;
end $$;
drop trigger if exists trg_notify_group_message on public.group_messages;
create trigger trg_notify_group_message after insert on public.group_messages
  for each row execute function public.notify_group_message();

-- Every way a member goes (leave_group, remove_group_member, account deletion cascading
-- from auth.users) passes through here, so a group is never left without an owner:
--   last member gone          -> the group (and its messages) is deleted
--   the owner gone, others in -> longest-standing admin, else longest-standing member, owns it
create or replace function public.group_member_departed() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_next uuid;
begin
  if not exists (select 1 from public.group_members where group_id = old.group_id) then
    delete from public.group_chats where id = old.group_id;
  elsif not exists (select 1 from public.group_members where group_id = old.group_id and role = 'owner') then
    select user_id into v_next from public.group_members where group_id = old.group_id
      order by (role = 'admin') desc, joined_at asc, user_id asc limit 1;
    update public.group_members set role = 'owner' where group_id = old.group_id and user_id = v_next;
  end if;
  return null;
end $$;
drop trigger if exists trg_group_member_departed on public.group_members;
create trigger trg_group_member_departed after delete on public.group_members
  for each row execute function public.group_member_departed();

-- Unsend: a notification still previewing the deleted message is removed, so unsent text
-- does not linger in anyone's inbox (same rule as 1:1 messages).
create or replace function public.unnotify_group_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.notifications where type = 'group_message' and payload->>'messageId' = old.id::text;
  return null;
end $$;
drop trigger if exists trg_unnotify_group_message on public.group_messages;
create trigger trg_unnotify_group_message after delete on public.group_messages
  for each row execute function public.unnotify_group_message();

-- Notification types: existing list + the two group types.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite', 'birthday',
  'group_message', 'group_added'
]::text[]));

-- Live delivery: Realtime applies the SELECT policy per subscriber.
alter publication supabase_realtime add table public.group_messages;
