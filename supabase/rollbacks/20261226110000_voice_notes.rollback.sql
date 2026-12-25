-- Rollback for 20261226110000_voice_notes.sql. Run only with approval.
-- Messages stay ("🎤 0:12") but recordings can no longer be played. Object keys are kept in
-- public.voice_note_trash_kept so the private bucket can be emptied afterwards.
begin;
create table if not exists public.voice_note_trash_kept as select object_key from public.voice_note_trash union select object_key from public.voice_notes;
revoke all on public.voice_note_trash_kept from anon, authenticated;
alter table public.voice_note_trash_kept enable row level security;
drop trigger if exists trg_check_voice_note on public.direct_messages;
drop trigger if exists trg_check_voice_note on public.group_messages;
drop trigger if exists trg_drop_voice_note on public.direct_messages;
drop trigger if exists trg_drop_voice_note on public.group_messages;
drop policy if exists "voice notes with their message" on public.voice_notes;
alter table public.direct_messages drop column if exists voice_note_id;
alter table public.group_messages drop column if exists voice_note_id;
drop table if exists public.voice_notes, public.voice_note_trash cascade;
drop function if exists public.check_voice_note(), public.drop_voice_note(), public.trash_voice_note(), public.can_send_voice(uuid, uuid);
commit;
