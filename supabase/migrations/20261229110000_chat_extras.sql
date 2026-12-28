-- NOT APPLIED to production. Requires 20261226160000_join_outings.sql and 20261226230000_outing_voice.sql.
--
-- Replies, corrections, photos, outings sent as a card, "typing" and "online".
--   * A reply points at a message of the same conversation, never another one.
--   * A correction is the sender's own, plain text only, for 15 minutes, and always says "edited".
--   * A photo is as private as a voice note: private bucket, no public address, seen exactly by
--     those who can read the message. To one person it needs an answer from them first.
--   * An outing card gives nothing the sender couldn't already give: a private outing needs an
--     organiser's invite link, and resetting that link closes the card too.
--   * Typing and online are never written down. The channels are private: this database decides who
--     may listen. "Online" is off until each person says yes, and works both ways only.
-- Rollback: supabase/rollbacks/20261229110000_chat_extras.rollback.sql
begin;

create table if not exists public.chat_photos (
  id uuid primary key,                       -- chosen by the sender's app: retrying is idempotent
  owner_id uuid not null references auth.users(id) on delete cascade,
  peer_id uuid references auth.users(id) on delete cascade,
  group_id uuid references public.group_chats(id) on delete cascade,
  trip_id uuid references public.collaborative_trips(id) on delete cascade,
  object_key text not null unique,
  bytes integer not null check (bytes between 1 and 3145728),
  width integer not null check (width between 1 and 4000),
  height integer not null check (height between 1 and 4000),
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now(),
  constraint chat_photo_one_target check (num_nonnulls(peer_id, group_id, trip_id) = 1)
);
create index if not exists chat_photos_owner_idx on public.chat_photos (owner_id, created_at desc);
alter table public.chat_photos enable row level security;
revoke all on public.chat_photos from anon, authenticated;
grant select on public.chat_photos to authenticated;
grant all on public.chat_photos to service_role;

alter table public.direct_messages
  add column if not exists reply_to uuid references public.direct_messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists photo_id uuid references public.chat_photos(id) on delete set null,
  add column if not exists trip_id uuid references public.collaborative_trips(id) on delete set null,
  add column if not exists trip_token text;
alter table public.group_messages
  add column if not exists reply_to uuid references public.group_messages(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists photo_id uuid references public.chat_photos(id) on delete set null,
  add column if not exists trip_id uuid references public.collaborative_trips(id) on delete set null,
  add column if not exists trip_token text;
alter table public.trip_messages
  add column if not exists edited_at timestamptz,
  add column if not exists photo_id uuid references public.chat_photos(id) on delete set null;
create index if not exists direct_messages_reply_idx on public.direct_messages (reply_to) where reply_to is not null;
create index if not exists group_messages_reply_idx on public.group_messages (reply_to) where reply_to is not null;
create unique index if not exists direct_messages_photo_uniq on public.direct_messages (photo_id) where photo_id is not null;
create unique index if not exists group_messages_photo_uniq on public.group_messages (photo_id) where photo_id is not null;
create unique index if not exists trip_messages_photo_uniq on public.trip_messages (photo_id) where photo_id is not null;
grant insert (reply_to, photo_id, trip_id, trip_token) on public.direct_messages, public.group_messages to authenticated;

drop policy if exists "photos with their message" on public.chat_photos;
create policy "photos with their message" on public.chat_photos for select to authenticated using (
  owner_id = auth.uid()
  or exists (select 1 from public.direct_messages d where d.photo_id = chat_photos.id)
  or exists (select 1 from public.group_messages g where g.photo_id = chat_photos.id)
  or exists (select 1 from public.trip_messages m where m.photo_id = chat_photos.id)
);

-- May the caller put a photo here right now? To one person: only once they have written back or
-- accepted a request, the same rule as calls, so nobody receives a photo from someone they never answered.
create or replace function public.can_send_photo(p_peer uuid, p_group uuid, p_trip uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and num_nonnulls(p_peer, p_group, p_trip) = 1 and case
    when p_peer is not null then p_peer <> auth.uid() and not public.is_blocked(auth.uid(), p_peer) and public.call_ready(auth.uid(), p_peer)
    when p_group is not null then public.is_group_member(p_group)
    else public.can_send_voice_trip(p_trip) end;
$$;

create or replace function public.check_chat_extras() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(new); v_from uuid := coalesce(r->>'sender_id', r->>'user_id')::uuid; p public.chat_photos; t public.collaborative_trips; i public.trip_invites;
begin
  new.edited_at := null;                     -- only edit_message sets it
  if tg_table_name = 'direct_messages' and new.reply_to is not null and not exists (
       select 1 from public.direct_messages m where m.id = new.reply_to
          and (m.sender_id, m.recipient_id) in ((v_from, (r->>'recipient_id')::uuid), ((r->>'recipient_id')::uuid, v_from)))
     or tg_table_name = 'group_messages' and new.reply_to is not null and not exists (
       select 1 from public.group_messages m where m.id = new.reply_to and m.group_id = (r->>'group_id')::uuid) then
    raise exception 'reply target is not in this chat' using errcode = '42501';
  end if;

  if new.photo_id is not null then
    select * into p from public.chat_photos where id = new.photo_id;
    if p.id is null or p.owner_id is distinct from v_from or p.status <> 'ready' or new.voice_note_id is not null or r->>'is_ai_response' = 'true'
       or p.peer_id is distinct from (case when tg_table_name = 'direct_messages' then (r->>'recipient_id')::uuid end)
       or p.group_id is distinct from (case when tg_table_name = 'group_messages' then (r->>'group_id')::uuid end)
       or p.trip_id is distinct from (case when tg_table_name = 'trip_messages' then (r->>'trip_id')::uuid end)
       or exists (select 1 from public.direct_messages where photo_id = p.id) or exists (select 1 from public.group_messages where photo_id = p.id)
       or exists (select 1 from public.trip_messages where photo_id = p.id) then
      raise exception 'photo not available' using errcode = '42501';
    end if;
    new.body := '📷';                         -- what lists and notifications show
  end if;

  if tg_table_name <> 'trip_messages' and r->>'trip_id' is not null then
    select * into t from public.collaborative_trips where id = (r->>'trip_id')::uuid;
    if t.id is null or new.photo_id is not null or new.voice_note_id is not null or not public.is_trip_participant(t.id, v_from)
       or public.outing_state(t.id) in ('over', 'cancelled')
       or t.is_surprise and (t.honoree_id = (r->>'recipient_id')::uuid
         or exists (select 1 from public.group_members g where g.group_id = (r->>'group_id')::uuid and g.user_id = t.honoree_id)) then
      raise exception 'outing not available' using errcode = '42501';
    end if;
    if not t.is_public then
      select * into i from public.trip_invites where trip_id = t.id;
      if not public.is_trip_editor(t.id, v_from) or i.token is null or i.token is distinct from (r->>'trip_token') or i.expires_at < now() then
        raise exception 'outing not available' using errcode = '42501';
      end if;
    end if;
    new.body := '🗺️ ' || left(t.title, 200);
  end if;
  return new;
end $$;
-- Runs after check_voice_note (triggers go by name) and before the notification.
drop trigger if exists trg_extras on public.direct_messages;
create trigger trg_extras before insert on public.direct_messages for each row execute function public.check_chat_extras();
drop trigger if exists trg_extras on public.group_messages;
create trigger trg_extras before insert on public.group_messages for each row execute function public.check_chat_extras();
drop trigger if exists trg_extras on public.trip_messages;
create trigger trg_extras before insert on public.trip_messages for each row execute function public.check_chat_extras();

-- Message gone -> photo gone; the object joins the queue the voice notes already use.
create or replace function public.drop_chat_photo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.photo_id is not null then delete from public.chat_photos where id = old.photo_id; end if;
  return null;
end $$;
drop trigger if exists trg_drop_chat_photo on public.direct_messages;
create trigger trg_drop_chat_photo after delete on public.direct_messages for each row execute function public.drop_chat_photo();
drop trigger if exists trg_drop_chat_photo on public.group_messages;
create trigger trg_drop_chat_photo after delete on public.group_messages for each row execute function public.drop_chat_photo();
drop trigger if exists trg_drop_chat_photo on public.trip_messages;
create trigger trg_drop_chat_photo after delete on public.trip_messages for each row execute function public.drop_chat_photo();
drop trigger if exists trg_trash_chat_photo on public.chat_photos;
create trigger trg_trash_chat_photo after delete on public.chat_photos for each row execute function public.trash_voice_note();

create or replace function public.edit_message(p_where text, p_id uuid, p_body text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_body text := btrim(p_body); v_was text; v_at timestamptz; v_now timestamptz := now();
begin
  if v_me is null or p_where not in ('direct', 'group', 'trip') then raise exception 'EDIT_NO' using errcode = '42501'; end if;
  if v_body is null or v_body = '' or char_length(v_body) > (case when p_where = 'direct' then 1000 else 2000 end) then raise exception 'EDIT_NO' using errcode = '22023'; end if;
  if p_where = 'direct' then
    select body, created_at into v_was, v_at from public.direct_messages m where id = p_id and sender_id = v_me and voice_note_id is null and photo_id is null and trip_id is null and venue_id is null and event_id is null
       and not public.is_blocked(v_me, m.recipient_id) for update;
  elsif p_where = 'group' then
    select body, created_at into v_was, v_at from public.group_messages m where id = p_id and sender_id = v_me and voice_note_id is null and photo_id is null and trip_id is null and venue_id is null and event_id is null
       and public.is_group_member(m.group_id) for update;
  else
    select body, created_at into v_was, v_at from public.trip_messages m where id = p_id and user_id = v_me and not is_ai_response and voice_note_id is null and photo_id is null and payload is null
       and public.can_send_voice_trip(m.trip_id) for update;
  end if;
  if v_was is null then raise exception 'EDIT_NO' using errcode = '42501'; end if;
  if v_at < v_now - interval '15 minutes' then raise exception 'EDIT_LATE' using errcode = '55000'; end if;
  if v_was = v_body then return null; end if;
  if p_where = 'direct' then update public.direct_messages set body = v_body, edited_at = v_now where id = p_id;
  elsif p_where = 'group' then update public.group_messages set body = v_body, edited_at = v_now where id = p_id;
  else update public.trip_messages set body = v_body, edited_at = v_now where id = p_id; end if;
  -- An unread notice must not keep saying what was corrected.
  update public.notifications set body = case type when 'message' then left(v_body, 120) else split_part(body, ': ', 1) || ': ' || left(v_body, 100) end
   where read_at is null and type in ('message', 'group_message') and payload->>'messageId' = p_id::text;
  return v_now;
end $$;

-- Who may listen on, and speak in, a private channel.
--   chat:dm:<lower id>:<higher id>, chat:group:<id>, chat:trip:<id>   typing, between people already talking
--   online:<id>                                                       that person speaks; others only listen
alter table public.user_settings add column if not exists show_online boolean; -- null: never asked, so off
create or replace function public.chat_topic_ok(p_topic text, p_speak boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); k text[] := string_to_array(p_topic, ':'); a uuid; b uuid;
begin
  if v_me is null or k[1] not in ('chat', 'online') then return false; end if;
  if k[1] = 'online' then
    a := k[2]::uuid;
    if a = v_me then return coalesce((select show_online from public.user_settings where user_id = v_me), false); end if;
    return not p_speak and not public.is_blocked(v_me, a) and not public.is_restricted_by(a, v_me)
       and public.call_ready(v_me, a) and public.call_ready(a, v_me)
       and (select count(*) from public.user_settings where user_id in (v_me, a) and show_online) = 2;
  end if;
  if k[2] = 'group' then return public.is_group_member(k[3]::uuid); end if;
  if k[2] = 'trip' then return public.is_trip_participant(k[3]::uuid, v_me); end if;
  if k[2] <> 'dm' then return false; end if;
  a := k[3]::uuid; b := k[4]::uuid;
  if v_me not in (a, b) or a >= b then return false; end if;
  if v_me = b then b := a; end if;           -- b: the other person
  return not public.is_blocked(v_me, b) and not public.is_restricted_by(b, v_me) and not public.is_restricted_by(v_me, b)
     and public.call_ready(v_me, b) and public.call_ready(b, v_me);
exception when invalid_text_representation then return false;
end $$;
drop policy if exists "chat channels listen" on realtime.messages;
create policy "chat channels listen" on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and public.chat_topic_ok((select realtime.topic()), false));
drop policy if exists "chat channels speak" on realtime.messages;
create policy "chat channels speak" on realtime.messages for insert to authenticated
  with check (extension in ('broadcast', 'presence') and public.chat_topic_ok((select realtime.topic()), true));

revoke all on function public.can_send_photo(uuid, uuid, uuid), public.check_chat_extras(), public.drop_chat_photo(), public.edit_message(text, uuid, text), public.chat_topic_ok(text, boolean) from public, anon, authenticated;
grant execute on function public.can_send_photo(uuid, uuid, uuid), public.edit_message(text, uuid, text), public.chat_topic_ok(text, boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
