-- Rollback for 20261226120000_calls.sql. Run only with approval. Data loss: call history and
-- missed-call notifications. To only switch calls off: update call_settings set enabled = false;
begin;
select cron.unschedule('purday-sweep-calls');
delete from public.notifications where type = 'call_missed';
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'nearby_alert', 'recommendation', 'organizer_update', 'registration_closing',
  'date_approaching', 'feedback_prompt', 'new_follower', 'radar_alert', 'message', 'story_like',
  'tag_request', 'tag_accepted', 'message_request', 'trip_invite', 'birthday', 'group_message', 'group_added'
]::text[]));
drop table if exists public.call_token_requests, public.call_participants, public.calls, public.call_settings cascade;
drop function if exists public.is_in_call(uuid), public.call_eligible(uuid, uuid), public.finish_call(uuid, text), public.sweep_calls(),
  public.start_call(text, uuid, boolean), public.join_call(uuid), public.decline_call(uuid), public.leave_call(uuid), public.can_end_call(uuid),
  public.end_call(uuid), public.call_heartbeat(uuid), public.call_access(uuid), public.calls_enabled(),
  public.call_token_gate(uuid, text), public.outing_over(uuid);
alter table public.user_settings drop column if exists allow_calls;
commit;
