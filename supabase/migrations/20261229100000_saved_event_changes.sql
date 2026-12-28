-- 1. Someone who saved an event hears once when it is cancelled, postponed, moved to another day or
--    hour, or on again. Respects the "event reminders" setting. Nothing is sent for past events.
-- 2. trip_messages: rights nobody uses are taken back (row rules already refused them).
-- Undo: drop trigger events_tell_savers on public.events; drop function public.tell_savers_of_change();
--       grant truncate, trigger, references, update on public.trip_messages to anon, authenticated;
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'notifications_type_check' and conrelid = 'public.notifications'::regclass;
  if def is null then raise exception 'notifications_type_check not found'; end if;
  if def not like '%event_change%' then
    execute 'alter table public.notifications drop constraint notifications_type_check';
    execute 'alter table public.notifications add constraint notifications_type_check ' || replace(def, '''event_reminder''::text', '''event_reminder''::text, ''event_change''::text');
  end if;
end $$;

create or replace function public.tell_savers_of_change() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_change text; v_zone text := case new.market when 'ZW' then 'Africa/Harare' else 'Africa/Algiers' end;
begin
  if coalesce(old.visible_until, '-infinity') <= now() then return new; end if; -- it was already over
  if new.status is distinct from old.status and new.status in ('cancelled', 'postponed') then v_change := new.status;
  elsif new.status in ('cancelled', 'postponed') then return new;
  elsif old.start_time is not null and new.start_time is not null
    and ((old.start_time at time zone v_zone)::date <> (new.start_time at time zone v_zone)::date
      or (old.start_time_known and new.start_time_known and abs(extract(epoch from new.start_time - old.start_time)) >= 900)) then v_change := 'moved';
  elsif old.status in ('cancelled', 'postponed') and new.status is distinct from old.status then v_change := 'back';
  else return new; end if;
  -- An unread notice about the same event is replaced, so only the latest state is read.
  delete from public.notifications where event_id = new.id and type = 'event_change' and read_at is null;
  insert into public.notifications (user_id, type, title, body, event_id, route, payload, market)
  select distinct s.user_id, 'event_change',
    case v_change when 'cancelled' then 'Cancelled: ' when 'postponed' then 'Postponed: ' when 'moved' then 'New date: ' else 'On again: ' end || new.title,
    null::text, new.id, 'ListingDetail',
    jsonb_build_object('kind', 'event', 'change', v_change, 'event', new.title, 'from', old.start_time, 'to', new.start_time, 'fromKnown', old.start_time_known, 'toKnown', new.start_time_known), new.market
  from public.saved_items s join public.user_settings us on us.user_id = s.user_id
  where s.event_id = new.id and us.notify_event_reminders;
  return new;
end $$;
revoke all on function public.tell_savers_of_change() from public, anon, authenticated;
drop trigger if exists events_tell_savers on public.events;
create trigger events_tell_savers after update of status, start_time on public.events for each row execute function public.tell_savers_of_change();

revoke truncate, trigger, references, update on public.trip_messages from anon, authenticated;
