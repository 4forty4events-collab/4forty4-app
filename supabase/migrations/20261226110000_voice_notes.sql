-- NOT APPLIED to production. Requires 20261225180000_group_conversations.sql.
--
-- Voice notes in 1:1 and group conversations.
--   * The recording lives in a PRIVATE bucket. Nothing public ever points at it; the
--     `voice-note` edge function signs short-lived links after asking this database.
--   * The message is the only key to a recording: you can hear it exactly when RLS lets you
--     read the message that carries it (membership and blocks included).
--   * Clients never write voice_notes. The edge function (service role) registers an upload,
--     checks what arrived, and only then is it 'ready' to be attached, once, by its owner,
--     to the conversation it was recorded for.
--   * Retention: a recording lives as long as its message. Unsending, deleting an account or
--     deleting a group removes the row, which queues the object for deletion.
-- Rollback: supabase/rollbacks/20261226110000_voice_notes.rollback.sql
begin;

create table if not exists public.voice_notes (
  id uuid primary key,                       -- chosen by the sender's app: retrying is idempotent
  owner_id uuid not null references auth.users(id) on delete cascade,
  peer_id uuid references auth.users(id) on delete cascade,
  group_id uuid references public.group_chats(id) on delete cascade,
  object_key text not null unique,
  mime text not null check (mime in ('audio/mp4', 'audio/webm', 'audio/ogg')),
  bytes integer not null check (bytes between 1 and 4194304),
  duration_ms integer not null check (duration_ms between 500 and 305000),
  waveform smallint[] not null default '{}' check (coalesce(array_length(waveform, 1), 0) <= 64),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now(),
  constraint voice_note_one_target check (num_nonnulls(peer_id, group_id) = 1)
);
create index if not exists voice_notes_owner_idx on public.voice_notes (owner_id, created_at desc);

-- Objects to delete from storage. Service role only.
create table if not exists public.voice_note_trash (
  object_key text primary key, queued_at timestamptz not null default now()
);

alter table public.direct_messages add column if not exists voice_note_id uuid references public.voice_notes(id) on delete set null;
alter table public.group_messages add column if not exists voice_note_id uuid references public.voice_notes(id) on delete set null;
-- One recording, one message: a retried send cannot post it twice.
create unique index if not exists direct_messages_voice_uniq on public.direct_messages (voice_note_id) where voice_note_id is not null;
create unique index if not exists group_messages_voice_uniq on public.group_messages (voice_note_id) where voice_note_id is not null;

alter table public.voice_notes enable row level security;
alter table public.voice_note_trash enable row level security;
revoke all on public.voice_notes, public.voice_note_trash from anon, authenticated;
grant select on public.voice_notes to authenticated;
grant all on public.voice_notes, public.voice_note_trash to service_role;
grant insert (voice_note_id) on public.direct_messages, public.group_messages to authenticated;

-- The subqueries run under the reader's own RLS, so this is exactly "can read the message".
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
drop trigger if exists trg_check_voice_note on public.direct_messages;
create trigger trg_check_voice_note before insert on public.direct_messages for each row execute function public.check_voice_note();
drop trigger if exists trg_check_voice_note on public.group_messages;
create trigger trg_check_voice_note before insert on public.group_messages for each row execute function public.check_voice_note();

-- Message gone -> recording gone (unsend, account deletion, group deletion).
create or replace function public.drop_voice_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.voice_note_id is not null then delete from public.voice_notes where id = old.voice_note_id; end if;
  return null;
end $$;
drop trigger if exists trg_drop_voice_note on public.direct_messages;
create trigger trg_drop_voice_note after delete on public.direct_messages for each row execute function public.drop_voice_note();
drop trigger if exists trg_drop_voice_note on public.group_messages;
create trigger trg_drop_voice_note after delete on public.group_messages for each row execute function public.drop_voice_note();

create or replace function public.trash_voice_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.voice_note_trash (object_key) values (old.object_key) on conflict do nothing;
  return null;
end $$;
drop trigger if exists trg_trash_voice_note on public.voice_notes;
create trigger trg_trash_voice_note after delete on public.voice_notes for each row execute function public.trash_voice_note();

revoke all on function public.check_voice_note(), public.drop_voice_note(), public.trash_voice_note() from public, anon, authenticated;

-- May the caller send into this conversation right now? Asked before accepting an upload; the
-- message insert enforces the same rules again. A voice note never opens a conversation.
create or replace function public.can_send_voice(p_peer uuid, p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_group is not null then exists (select 1 from public.group_members where group_id = p_group and user_id = auth.uid())
    else p_peer is not null and not public.is_blocked(auth.uid(), p_peer)
      and exists (select 1 from public.direct_messages d where (d.sender_id = auth.uid() and d.recipient_id = p_peer) or (d.sender_id = p_peer and d.recipient_id = auth.uid()))
  end;
$$;
revoke all on function public.can_send_voice(uuid, uuid) from public, anon;
grant execute on function public.can_send_voice(uuid, uuid) to authenticated;
commit;
