-- APPLIED to production 2026-12-22 (approved). Birthdays between friends, and surprise outings.
--
-- What it adds
--   1. birthdays: a person's own birthday as DAY AND MONTH ONLY (no year is ever stored),
--      who may see it ('nobody' by default, or 'friends'), and whether they want to be
--      reminded of friends' birthdays. Readable and writable only by its owner.
--   2. "Friends" = both follow each other and neither has blocked the other
--      (are_friends). Nobody else ever learns a birthday, not even that one is set.
--   3. upcoming_friend_birthdays(today, days): the caller's friends who chose to share,
--      with a birthday in the next `days` (max 31). Nothing if the caller turned reminders off.
--   4. claim_birthday_reminders(today): writes at most one 'birthday' notification per
--      friend per year, on the day itself. Called by the app when it opens; no scheduler.
--   5. Surprise outings: collaborative_trips gains honoree_id, is_surprise and occasion.
--      create_surprise_outing() makes one for a friend. While it is a surprise:
--        * the honoree cannot be added to it, by any path (trigger on trip_participants);
--        * it cannot be made public, so it never appears as a blueprint;
--        * nobody can post a day post from its stops (posts would reach the honoree's feed);
--        * only the owner can end the surprise; honoree and occasion can't be changed by clients.
--      create_celebration_outing() is the open version: the honoree is on it from the start.
--      reveal_surprise() ends it and adds the honoree, who then gets the normal
--      "X added you to an outing" notification. Nothing reaches the honoree before that.
--
-- Data: two new nullable/defaulted columns sets on existing rows (no row changes meaning),
-- one new table, one notification type added. No existing row is modified.
-- Depends on: public.is_blocked (safety_visibility), public.follows, public.notifications,
-- public.trip_role / is_trip_participant (coordination_engine), public.posts.

-- 1. Birthdays -----------------------------------------------------------------------
create table if not exists public.birthdays (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  month      smallint check (month between 1 and 12),
  day        smallint check (day between 1 and 31),
  share_with text not null default 'nobody' check (share_with in ('nobody', 'friends')),
  remind     boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint birthdays_both_or_neither check ((month is null) = (day is null)),
  constraint birthdays_real_day check (
    month is null or day <= case month when 2 then 29 when 4 then 30 when 6 then 30 when 9 then 30 when 11 then 30 else 31 end)
);

alter table public.birthdays enable row level security;
revoke all on public.birthdays from anon;
grant select, insert, update, delete on public.birthdays to authenticated;
drop policy if exists "birthdays own" on public.birthdays;
create policy "birthdays own" on public.birthdays
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2. Friends -------------------------------------------------------------------------
create or replace function public.are_friends(p_a uuid, p_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_a is not null and p_b is not null and p_a <> p_b
     and exists (select 1 from public.follows where follower_id = p_a and following_id = p_b)
     and exists (select 1 from public.follows where follower_id = p_b and following_id = p_a)
     and not public.is_blocked(p_a, p_b)
$$;
revoke all on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- The next occurrence of a day/month on or after p_from. 29 February is the 28th in a
-- year without one.
create or replace function public.next_birthday(p_month int, p_day int, p_from date) returns date
language plpgsql immutable as $$
declare
  y int := extract(year from p_from)::int;
  d date;
  pick date;
begin
  for i in 0..1 loop
    d := make_date(y + i, p_month, 1);
    pick := d + (least(p_day, extract(day from (d + interval '1 month' - interval '1 day'))::int) - 1);
    if pick >= p_from then return pick; end if;
  end loop;
  return pick;
end $$;

-- 3. Upcoming friends' birthdays --------------------------------------------------------
create or replace function public.upcoming_friend_birthdays(p_today date, p_days int default 14)
returns table (user_id uuid, full_name text, avatar_url text, month smallint, day smallint, on_date date, days_until int)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then return; end if;
  if p_today is null or abs(p_today - current_date) > 1 then raise exception 'Bad date.'; end if;
  if not coalesce((select b.remind from public.birthdays b where b.user_id = v_me), true) then return; end if;
  return query
    select b.user_id, p.full_name, p.avatar_url, b.month, b.day,
           public.next_birthday(b.month, b.day, p_today) as on_date,
           (public.next_birthday(b.month, b.day, p_today) - p_today)::int as days_until
      from public.birthdays b
      join public.public_profiles p on p.id = b.user_id
     where b.share_with = 'friends' and b.month is not null
       and public.are_friends(v_me, b.user_id)
       and public.next_birthday(b.month, b.day, p_today) - p_today <= least(greatest(coalesce(p_days, 14), 0), 31)
     order by 7, 2;
end $$;
revoke all on function public.upcoming_friend_birthdays(date, int) from public, anon;
grant execute on function public.upcoming_friend_birthdays(date, int) to authenticated;

-- 4. Reminders: once per friend per year, on the day -----------------------------------
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite', 'birthday'
]::text[]));

create unique index if not exists notifications_birthday_once
  on public.notifications (user_id, (payload->>'actorId'), (payload->>'year'))
  where type = 'birthday';

create or replace function public.claim_birthday_reminders(p_today date) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_n int;
begin
  if v_me is null then return 0; end if;
  insert into public.notifications (user_id, type, title, body, route, payload)
  select v_me, 'birthday',
         'Today is ' || coalesce(nullif(btrim(f.full_name), ''), 'a friend') || '''s birthday',
         'Make their day special.',
         'Main',
         jsonb_build_object('screen', 'TripsTab', 'actorId', f.user_id, 'year', extract(year from p_today)::int)
    from public.upcoming_friend_birthdays(p_today, 0) f
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.claim_birthday_reminders(date) from public, anon;
grant execute on function public.claim_birthday_reminders(date) to authenticated;

-- 5. Surprise outings -----------------------------------------------------------------
alter table public.collaborative_trips
  add column if not exists honoree_id uuid references auth.users(id) on delete set null,
  add column if not exists is_surprise boolean not null default false,
  add column if not exists occasion text check (occasion in ('birthday', 'celebration'));

create or replace function public.guard_trip_surprise() returns trigger
language plpgsql set search_path = public as $$
begin
  -- The honoree's account was deleted (FK set null): the surprise simply ends.
  if tg_op = 'UPDATE' and new.honoree_id is null and old.honoree_id is not null then
    new.is_surprise := false;
  end if;
  if new.is_surprise and new.honoree_id is null then
    raise exception 'A surprise needs someone it is for.' using errcode = '23514';
  end if;
  if new.is_surprise and new.is_public then
    raise exception 'A surprise outing can''t be public.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and auth.uid() is not null then
    if (new.honoree_id is distinct from old.honoree_id and new.honoree_id is not null)
       or new.occasion is distinct from old.occasion then
      raise exception 'Who an outing is for can''t be changed.' using errcode = '42501';
    end if;
    if new.is_surprise and not old.is_surprise then
      raise exception 'An outing can''t become a surprise afterwards.' using errcode = '42501';
    end if;
    if old.is_surprise and not new.is_surprise and public.trip_role(new.id) is distinct from 'owner' then
      raise exception 'Only the organiser can end the surprise.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_trip_surprise() from public, anon, authenticated;
drop trigger if exists collaborative_trips_guard_surprise on public.collaborative_trips;
create trigger collaborative_trips_guard_surprise
  before insert or update on public.collaborative_trips
  for each row execute function public.guard_trip_surprise();

-- The honoree can't be on their own surprise, however they would be added.
create or replace function public.guard_trip_participant_surprise() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.collaborative_trips t
              where t.id = new.trip_id and t.is_surprise and t.honoree_id = new.user_id) then
    raise exception 'This outing is a surprise for them.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_trip_participant_surprise() from public, anon, authenticated;
drop trigger if exists trip_participants_guard_surprise on public.trip_participants;
create trigger trip_participants_guard_surprise
  before insert or update of user_id, trip_id on public.trip_participants
  for each row execute function public.guard_trip_participant_surprise();

-- Day posts from a surprise's stops would reach the honoree's feed: refused until revealed.
create or replace function public.guard_post_surprise() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.collaborative_trips t
     where t.is_surprise
       and (t.id = new.trip_id
            or t.id = (select ti.trip_id from public.trip_items ti where ti.id = new.trip_item_id))
  ) then
    raise exception 'This outing is still a surprise.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_post_surprise() from public, anon, authenticated;
drop trigger if exists trg_posts_guard_surprise on public.posts;
create trigger trg_posts_guard_surprise
  before insert or update of trip_item_id, trip_id on public.posts
  for each row execute function public.guard_post_surprise();

create or replace function public.create_surprise_outing(
  p_honoree uuid, p_title text, p_date date default null, p_market text default null, p_occasion text default 'birthday')
returns public.collaborative_trips
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_trip public.collaborative_trips;
begin
  if v_me is null then raise exception 'Sign in first.'; end if;
  if not public.are_friends(v_me, p_honoree) then
    raise exception 'You can plan a surprise for a friend: someone you follow who follows you back.' using errcode = '42501';
  end if;
  if p_occasion not in ('birthday', 'celebration') then raise exception 'Bad occasion.'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Give it a name.'; end if;

  insert into public.collaborative_trips (title, market, start_date, end_date, created_by, honoree_id, is_surprise, occasion)
  values (left(btrim(p_title), 120), p_market, p_date, p_date, v_me, p_honoree, true, p_occasion)
  returning * into v_trip;
  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, v_me, 'owner');
  return v_trip;
end $$;
revoke all on function public.create_surprise_outing(uuid, text, date, text, text) from public, anon;
grant execute on function public.create_surprise_outing(uuid, text, date, text, text) to authenticated;

-- An open celebration: the person it's for is on it from the start, as a viewer, and gets
-- the ordinary invitation. Same friendship rule as a surprise.
create or replace function public.create_celebration_outing(
  p_honoree uuid, p_title text, p_date date default null, p_market text default null, p_occasion text default 'birthday')
returns public.collaborative_trips
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_trip public.collaborative_trips;
begin
  if v_me is null then raise exception 'Sign in first.'; end if;
  if not public.are_friends(v_me, p_honoree) then
    raise exception 'You can plan a celebration for a friend: someone you follow who follows you back.' using errcode = '42501';
  end if;
  if p_occasion not in ('birthday', 'celebration') then raise exception 'Bad occasion.'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Give it a name.'; end if;

  insert into public.collaborative_trips (title, market, start_date, end_date, created_by, honoree_id, is_surprise, occasion)
  values (left(btrim(p_title), 120), p_market, p_date, p_date, v_me, p_honoree, false, p_occasion)
  returning * into v_trip;
  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, v_me, 'owner');
  insert into public.trip_participants (trip_id, user_id, role) values (v_trip.id, p_honoree, 'viewer');
  return v_trip;
end $$;
revoke all on function public.create_celebration_outing(uuid, text, date, text, text) from public, anon;
grant execute on function public.create_celebration_outing(uuid, text, date, text, text) to authenticated;

-- Ends the surprise and brings the honoree in (as a viewer; the owner can change it).
create or replace function public.reveal_surprise(p_trip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_t public.collaborative_trips;
begin
  if public.trip_role(p_trip) is distinct from 'owner' then raise exception 'Only the organiser can do that.' using errcode = '42501'; end if;
  select * into v_t from public.collaborative_trips where id = p_trip for update;
  if not v_t.is_surprise then return; end if;
  update public.collaborative_trips set is_surprise = false where id = p_trip;
  if v_t.honoree_id is not null and not public.is_blocked(auth.uid(), v_t.honoree_id) then
    insert into public.trip_participants (trip_id, user_id, role)
    values (p_trip, v_t.honoree_id, 'viewer')
    on conflict (trip_id, user_id) do nothing;
  end if;
end $$;
revoke all on function public.reveal_surprise(uuid) from public, anon;
grant execute on function public.reveal_surprise(uuid) to authenticated;
