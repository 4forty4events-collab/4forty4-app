-- Undo calls (20261226120000) and voice notes (20261226110000) FIRST: both refer to groups.
-- Rollback for 20261225180000_group_conversations.sql. Run only with approval.
-- Data loss: every group, membership and group message, and their notifications.
-- Order matters: group notifications must go before the old type rule comes back,
-- or restoring the constraint fails on those rows.
begin;
delete from public.notifications where type in ('group_message', 'group_added');
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite', 'birthday'
]::text[]));
-- Dropping the tables also removes group_messages from the supabase_realtime publication.
drop table if exists public.group_messages, public.group_members, public.group_chats cascade;
drop function if exists public.notify_group_message(), public.unnotify_group_message(),
  public.group_member_departed(), public.transfer_group_ownership(uuid, uuid), public.group_message_rate(),
  public.create_group(text, uuid[]), public.add_group_members(uuid, uuid[]), public.leave_group(uuid),
  public.remove_group_member(uuid, uuid), public.set_group_role(uuid, uuid, text), public.rename_group(uuid, text),
  public.mark_group_read(uuid), public.set_group_muted(uuid, boolean), public.can_add_to_group(uuid, uuid),
  public.is_group_member(uuid);
commit;
