-- Unsend also removes the recipient's notification for that message.
--
-- Found in the two-account acceptance test (2026-12-25): unsending deleted the message
-- from the thread for both people, but the "X sent you a message" notification keeps the
-- first 120 characters of the text in notifications.body. So the recipient could still
-- read an unsent message in their Notifications feed, while the dialog says it is
-- removed for both of you.
--
-- 1. notify_direct_message() now also records the message id in the payload. The body is
--    otherwise unchanged.
-- 2. An AFTER DELETE trigger on direct_messages deletes that message's notification.
--    Notifications written before this migration have no messageId. They are matched by
--    recipient + sender + the same created_at (both rows take now() in one transaction)
--    + the same truncated body.
--
-- A push notification already shown on a phone cannot be recalled. This removes the row
-- the app shows.
--
-- Touches no messages, no other notification types, and no grants or policies.
-- Rollback: supabase/rollbacks/20261225150000_dm_unsend_notification.sql

begin;

create or replace function public.notify_direct_message()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_sender text;
begin
  -- A trusted server-side write that has already been surfaced to the recipient another
  -- way. Only respond_to_message_request sets this, and only for the single insert that
  -- delivers an accepted request.
  if coalesce(current_setting('purday.suppress_dm_notify', true), '') = 'on' then
    return null;
  end if;
  select coalesce(full_name, 'Someone') into v_sender from public.public_profiles where id = new.sender_id;
  insert into public.notifications (user_id, type, title, body, route, payload)
  values (new.recipient_id, 'message', v_sender || ' sent you a message', left(new.body, 120),
          'DmThread', jsonb_build_object('otherUserId', new.sender_id, 'otherName', v_sender, 'messageId', new.id));
  return null;
end $function$;

create or replace function public.unnotify_direct_message()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  delete from public.notifications n
   where n.user_id = old.recipient_id
     and n.type = 'message'
     and (
       n.payload->>'messageId' = old.id::text
       or (n.payload->>'messageId' is null
           and n.payload->>'otherUserId' = old.sender_id::text
           and n.created_at = old.created_at
           and n.body is not distinct from left(old.body, 120))
     );
  return null;
end $function$;

revoke all on function public.unnotify_direct_message() from public, anon, authenticated;

drop trigger if exists trg_unnotify_direct_message on public.direct_messages;
create trigger trg_unnotify_direct_message
  after delete on public.direct_messages
  for each row execute function public.unnotify_direct_message();

insert into supabase_migrations.schema_migrations (version, name)
values ('20261225150000', 'dm_unsend_notification')
on conflict (version) do nothing;

commit;
