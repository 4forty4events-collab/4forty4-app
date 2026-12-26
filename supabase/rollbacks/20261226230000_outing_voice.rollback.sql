-- Undoes 20261226230000_outing_voice.sql. Voice messages in outing chats are deleted; everything else stays.
begin;
delete from public.trip_messages where voice_note_id is not null; -- their recordings are queued for deletion
drop trigger if exists trg_check_voice_note on public.trip_messages;
drop trigger if exists trg_keep_voice_note on public.trip_messages;
drop trigger if exists trg_drop_voice_note on public.trip_messages;
drop function if exists public.keep_voice_note();
drop function if exists public.can_send_voice_trip(uuid);
drop policy if exists "voice notes with their message" on public.voice_notes;
create policy "voice notes with their message" on public.voice_notes for select to authenticated using (
  owner_id = auth.uid()
  or exists (select 1 from public.direct_messages d where d.voice_note_id = voice_notes.id)
  or exists (select 1 from public.group_messages g where g.voice_note_id = voice_notes.id)
);

create or replace function public.check_voice_note() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.voice_notes;
begin
  if new.voice_note_id is null then return new; end if;
  select * into v from public.voice_notes where id = new.voice_note_id;
  if v.id is null or v.owner_id <> new.sender_id or v.status <> 'ready' then
    raise exception 'voice note not available' using errcode = '42501';
  end if;
  if tg_table_name = 'direct_messages' and v.peer_id is distinct from (to_jsonb(new)->>'recipient_id')::uuid
     or tg_table_name = 'group_messages' and v.group_id is distinct from (to_jsonb(new)->>'group_id')::uuid
     or exists (select 1 from public.direct_messages where voice_note_id = v.id)
     or exists (select 1 from public.group_messages where voice_note_id = v.id) then
    raise exception 'voice note not available' using errcode = '42501';
  end if;
  -- What lists and notifications show; never free text typed by the client.
  new.body := '🎤 ' || (v.duration_ms / 60000) || ':' || lpad(((v.duration_ms / 1000) % 60)::text, 2, '0');
  return new;
end $$;
alter table public.trip_messages replica identity default;
alter table public.trip_messages drop column if exists voice_note_id;
delete from public.voice_notes where trip_id is not null;
alter table public.voice_notes drop constraint if exists voice_note_one_target;
alter table public.voice_notes drop column if exists trip_id;
alter table public.voice_notes add constraint voice_note_one_target check (num_nonnulls(peer_id, group_id) = 1);
delete from supabase_migrations.schema_migrations where version = '20261226230000';
notify pgrst, 'reload schema';
commit;
