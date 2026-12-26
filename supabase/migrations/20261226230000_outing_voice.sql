-- Voice messages in an outing's chat, under the same rule as elsewhere: you can hear a recording
-- exactly while you can read the message that carries it. Leaving, being removed or a block
-- between you ends that. Nothing shows until private storage is set up.
begin;
alter table public.voice_notes add column if not exists trip_id uuid references public.collaborative_trips(id) on delete cascade;
alter table public.voice_notes drop constraint if exists voice_note_one_target;
alter table public.voice_notes add constraint voice_note_one_target check (num_nonnulls(peer_id, group_id, trip_id) = 1);
alter table public.trip_messages add column if not exists voice_note_id uuid references public.voice_notes(id) on delete set null;
alter table public.trip_messages replica identity full; -- so an unsent message leaves everyone's screen at once
create unique index if not exists trip_messages_voice_uniq on public.trip_messages (voice_note_id) where voice_note_id is not null;

drop policy if exists "voice notes with their message" on public.voice_notes;
create policy "voice notes with their message" on public.voice_notes for select to authenticated using (
  owner_id = auth.uid()
  or exists (select 1 from public.direct_messages d where d.voice_note_id = voice_notes.id)
  or exists (select 1 from public.group_messages g where g.voice_note_id = voice_notes.id)
  or exists (select 1 from public.trip_messages m where m.voice_note_id = voice_notes.id)
);

create or replace function public.check_voice_note() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.voice_notes; r jsonb := to_jsonb(new);
begin
  if new.voice_note_id is null then return new; end if;
  select * into v from public.voice_notes where id = new.voice_note_id;
  if v.id is null or v.owner_id is distinct from coalesce(r->>'sender_id', r->>'user_id')::uuid or v.status <> 'ready'
     or tg_table_name = 'direct_messages' and v.peer_id is distinct from (r->>'recipient_id')::uuid
     or tg_table_name = 'group_messages' and v.group_id is distinct from (r->>'group_id')::uuid
     or tg_table_name = 'trip_messages' and v.trip_id is distinct from (r->>'trip_id')::uuid
     or exists (select 1 from public.direct_messages where voice_note_id = v.id)
     or exists (select 1 from public.group_messages where voice_note_id = v.id)
     or exists (select 1 from public.trip_messages where voice_note_id = v.id) then
    raise exception 'voice note not available' using errcode = '42501';
  end if;
  -- What lists and notifications show; never free text typed by the client.
  new.body := '🎤 ' || (v.duration_ms / 60000) || ':' || lpad(((v.duration_ms / 1000) % 60)::text, 2, '0');
  return new;
end $$;
drop trigger if exists trg_check_voice_note on public.trip_messages;
create trigger trg_check_voice_note before insert on public.trip_messages for each row execute function public.check_voice_note();
-- A sent message never changes which recording it carries.
create or replace function public.keep_voice_note() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.voice_note_id is not null and new.voice_note_id is distinct from old.voice_note_id then raise exception 'voice note not available' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists trg_keep_voice_note on public.trip_messages;
create trigger trg_keep_voice_note before update of voice_note_id on public.trip_messages for each row execute function public.keep_voice_note();
drop trigger if exists trg_drop_voice_note on public.trip_messages;
create trigger trg_drop_voice_note after delete on public.trip_messages for each row execute function public.drop_voice_note();

create or replace function public.can_send_voice_trip(p_trip uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_trip_participant(p_trip, auth.uid()) and exists (select 1 from public.collaborative_trips where id = p_trip and status is distinct from 'completed');
$$;
revoke all on function public.can_send_voice_trip(uuid), public.keep_voice_note() from public, anon;
grant execute on function public.can_send_voice_trip(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
