-- Rollback for 20261225150000_dm_unsend_notification.sql
-- Restores notify_direct_message() exactly as it was and removes the unsend trigger.
-- Notifications already written with a messageId keep it (harmless extra payload key).

begin;

drop trigger if exists trg_unnotify_direct_message on public.direct_messages;
drop function if exists public.unnotify_direct_message();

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
          'DmThread', jsonb_build_object('otherUserId', new.sender_id, 'otherName', v_sender));
  return null;
end $function$;

delete from supabase_migrations.schema_migrations where version = '20261225150000';

commit;
