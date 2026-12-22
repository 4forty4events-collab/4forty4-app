-- Rollback for 20261222130000_birthdays_and_surprise_outings.sql.
-- Removes birthdays (the table and every stored day/month), birthday reminders, and the
-- surprise columns. Any outing that is still a surprise becomes an ordinary private outing
-- (its honoree is simply not on it). Outings, stops and participants are kept.
drop trigger if exists trg_posts_guard_surprise on public.posts;
drop trigger if exists trip_participants_guard_surprise on public.trip_participants;
drop trigger if exists collaborative_trips_guard_surprise on public.collaborative_trips;
drop function if exists public.guard_post_surprise();
drop function if exists public.guard_trip_participant_surprise();
drop function if exists public.guard_trip_surprise();
drop function if exists public.reveal_surprise(uuid);
drop function if exists public.create_celebration_outing(uuid, text, date, text, text);
drop function if exists public.create_surprise_outing(uuid, text, date, text, text);
alter table public.collaborative_trips
  drop column if exists occasion,
  drop column if exists is_surprise,
  drop column if exists honoree_id;

drop function if exists public.claim_birthday_reminders(date);
drop index if exists public.notifications_birthday_once;
delete from public.notifications where type = 'birthday';
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite'
]::text[]));

drop function if exists public.upcoming_friend_birthdays(date, int);
drop function if exists public.next_birthday(int, int, date);
drop function if exists public.are_friends(uuid, uuid);
drop table if exists public.birthdays;
