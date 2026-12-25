-- Minimal Supabase-shaped base for testing migrations in isolation. Table shapes and RLS
-- policies copied from production's catalog (25 Dec 2026) for the objects the two
-- migrations depend on. No production data.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create publication supabase_realtime;

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text, avatar_url text,
  trust_tier text not null default 'standard', is_admin boolean not null default false, market text);
create view public.public_profiles as select id, full_name, avatar_url, trust_tier from public.profiles;
grant select on public.public_profiles to anon, authenticated;

create table public.user_blocks (blocker_id uuid not null, blocked_id uuid not null, created_at timestamptz not null default now(), primary key (blocker_id, blocked_id));
alter table public.user_blocks enable row level security;
create policy "blocks own read" on public.user_blocks for select using (auth.uid() = blocker_id);
create policy "blocks own insert" on public.user_blocks for insert with check (auth.uid() = blocker_id);
grant select, insert, delete on public.user_blocks to authenticated;

create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)); $$;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;
create or replace function public.blocked_user_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct uid), '{}'::uuid[]) from (
    select blocked_id as uid from public.user_blocks where blocker_id = auth.uid()
    union select blocker_id from public.user_blocks where blocked_id = auth.uid()) s; $$;
grant execute on function public.blocked_user_ids() to authenticated;

create table public.follows (follower_id uuid not null, following_id uuid not null, created_at timestamptz not null default now(), primary key (follower_id, following_id));
alter table public.follows enable row level security;
create policy "follows readable" on public.follows for select using (auth.uid() is not null and not (follower_id = any (blocked_user_ids())) and not (following_id = any (blocked_user_ids())));
create policy "follow self insert" on public.follows for insert with check (auth.uid() = follower_id);
grant select, insert, delete on public.follows to authenticated;

create table public.venues (id uuid primary key default gen_random_uuid(), name text not null);
grant select on public.venues to anon, authenticated;

create table public.events (
  id uuid primary key default gen_random_uuid(), venue_id uuid references public.venues(id), created_by uuid, title text not null,
  description text, category text, cover_image_url text, start_time timestamptz, end_time timestamptz,
  price_dzd numeric(10,2) default 0, is_free boolean default true, city text default 'Algiers', created_at timestamptz default now(),
  market text, tags text[] not null default '{}', price numeric, currency text, price_note text, contact_whatsapp text,
  contact_phone text, contact_instagram text, price_per_person numeric, price_type text, price_max numeric,
  duration_days integer not null default 1, is_featured boolean not null default false, community_rating numeric,
  community_review_count integer not null default 0, organizer_id uuid, source_url text, source_name text);
create unique index events_source_url_start_uniq on public.events (source_url, start_time) where source_url is not null;
alter table public.events enable row level security;
create policy "public read events" on public.events for select using (true);
grant select on public.events to anon, authenticated;

create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  type text not null, title text not null, body text, venue_id uuid, event_id uuid, route text, payload jsonb,
  read_at timestamptz, market text, created_at timestamptz not null default now(), pushed_at timestamptz);
alter table public.notifications add constraint notifications_type_check check (type = any (array['event_reminder','nearby_alert','recommendation','organizer_update','registration_closing','date_approaching','feedback_prompt','new_follower','radar_alert','message','story_like','tag_request','tag_accepted','message_request','trip_invite','birthday']::text[]));
alter table public.notifications enable row level security;
create policy "notifications read own" on public.notifications for select using (auth.uid() = user_id);
create policy "notifications update own" on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notifications delete own" on public.notifications for delete using (auth.uid() = user_id);
grant select, update, delete on public.notifications to authenticated;

create table public.direct_messages (id uuid primary key default gen_random_uuid(), sender_id uuid not null, recipient_id uuid not null,
  body text not null, story_id uuid, created_at timestamptz not null default now(), read_at timestamptz, post_id uuid, venue_id uuid, event_id uuid);
alter table public.direct_messages enable row level security;
create policy "dm participant read" on public.direct_messages for select using (((auth.uid() = sender_id) or (auth.uid() = recipient_id)) and not (sender_id = any (blocked_user_ids())) and not (recipient_id = any (blocked_user_ids())));
create policy "dm sender insert" on public.direct_messages for insert with check (auth.uid() = sender_id);
create policy "dm sender delete" on public.direct_messages for delete using (auth.uid() = sender_id);
grant select, insert, delete on public.direct_messages to authenticated;
create or replace function public.notify_direct_message() returns trigger language plpgsql security definer set search_path = public as $$
declare v_sender text; begin
  select coalesce(full_name, 'Someone') into v_sender from public.public_profiles where id = new.sender_id;
  insert into public.notifications (user_id, type, title, body, route, payload)
  values (new.recipient_id, 'message', v_sender || ' sent you a message', left(new.body, 120), 'DmThread', jsonb_build_object('otherUserId', new.sender_id));
  return null; end $$;
create trigger trg_notify_direct_message after insert on public.direct_messages for each row execute function public.notify_direct_message();
alter publication supabase_realtime add table public.direct_messages;

create table public.trip_participants (id uuid primary key default gen_random_uuid(), trip_id uuid not null, user_id uuid not null, role text not null default 'viewer', added_at timestamptz not null default now());
create table public.trip_messages (id uuid primary key default gen_random_uuid(), trip_id uuid not null, user_id uuid, body text, created_at timestamptz not null default now());
create or replace function public.is_trip_participant(p_trip uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trip_participants where trip_id = p_trip and user_id = auth.uid()); $$;
alter table public.trip_participants enable row level security;
create policy "participants read" on public.trip_participants for select using (is_trip_participant(trip_id));
alter table public.trip_messages enable row level security;
create policy "trip_messages read" on public.trip_messages for select using (is_trip_participant(trip_id) and ((user_id is null) or not (user_id = any (blocked_user_ids()))));
create policy "trip_messages insert own" on public.trip_messages for insert with check (is_trip_participant(trip_id) and user_id = auth.uid());
grant select on public.trip_participants to authenticated;
grant select, insert on public.trip_messages to authenticated;
alter publication supabase_realtime add table public.trip_messages;
