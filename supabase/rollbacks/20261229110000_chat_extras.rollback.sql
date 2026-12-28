-- Undoes 20261229110000_chat_extras.sql. Messages keep their text; photos sent in chats are deleted.
begin;
drop policy if exists "chat channels listen" on realtime.messages;
drop policy if exists "chat channels speak" on realtime.messages;
drop policy if exists "photos with their message" on public.chat_photos;
delete from public.direct_messages where photo_id is not null; -- their files are queued for deletion
delete from public.group_messages where photo_id is not null;
delete from public.trip_messages where photo_id is not null;
drop trigger if exists trg_extras on public.direct_messages;
drop trigger if exists trg_extras on public.group_messages;
drop trigger if exists trg_extras on public.trip_messages;
drop trigger if exists trg_drop_chat_photo on public.direct_messages;
drop trigger if exists trg_drop_chat_photo on public.group_messages;
drop trigger if exists trg_drop_chat_photo on public.trip_messages;
drop function if exists public.check_chat_extras(), public.drop_chat_photo(), public.edit_message(text, uuid, text), public.chat_topic_ok(text, boolean), public.can_send_photo(uuid, uuid, uuid);
alter table public.direct_messages drop column if exists reply_to, drop column if exists edited_at, drop column if exists photo_id, drop column if exists trip_id, drop column if exists trip_token;
alter table public.group_messages drop column if exists reply_to, drop column if exists edited_at, drop column if exists photo_id, drop column if exists trip_id, drop column if exists trip_token;
alter table public.trip_messages drop column if exists edited_at, drop column if exists photo_id;
delete from public.chat_photos; -- queues the rest
drop table if exists public.chat_photos;
alter table public.user_settings drop column if exists show_online;
notify pgrst, 'reload schema';
commit;
