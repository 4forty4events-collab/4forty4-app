-- Undoes 20261229100000_saved_event_changes.sql. The notices it sent are removed (their type goes away);
-- saved events and every other notification stay. Gives trip_messages back the rights it had.
begin;
drop trigger if exists events_tell_savers on public.events;
drop function if exists public.tell_savers_of_change();
delete from public.notifications where type = 'event_change';
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'notifications_type_check' and conrelid = 'public.notifications'::regclass;
  if def like '%event_change%' then
    execute 'alter table public.notifications drop constraint notifications_type_check';
    execute 'alter table public.notifications add constraint notifications_type_check ' || replace(def, '''event_change''::text, ', '');
  end if;
end $$;
grant truncate, trigger, references, update on public.trip_messages to anon, authenticated;
commit;
