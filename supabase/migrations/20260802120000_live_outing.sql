-- Stage 6 — Live Outing Mode: the outing becomes a thing that is HAPPENING.
--
-- Stage 5's research surfaced the gap precisely: `collaborative_trips.status` accepted
-- only 'active' and 'cancelled', and `trip_items` had no completion field, so an outing
-- could not represent progress through itself. That is a domain-model gap, not a UI gap,
-- and this migration closes it.
--
--   trip:  planned/active -> live -> completed          (+ cancelled at any point)
--   stop:  upcoming -> current -> completed | skipped
--
-- Check-in reuses the Stage 5 integrity rule exactly: the SERVER measures proximity from
-- coordinates it does not store, and a client can never mark its own arrival verified.
-- An unverified arrival is still recorded — you may check in anywhere — it simply is not
-- marked as confirmed, the same way an unverifiable "live" post becomes a memory.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push` (migration history desynced).
-- Idempotent: safe to re-run.
--
-- ORDER: requires 20260722130000_trip_fields (collaborative_trips.status) and
-- 20260801120000_experience_posts (posts.trip_id).

-- ============================================================================
-- 1) TRIP LIFECYCLE
-- ============================================================================
alter table public.collaborative_trips add column if not exists started_at timestamptz;
alter table public.collaborative_trips add column if not exists ended_at   timestamptz;

-- Widen the status vocabulary. The constraint is rebuilt as the full union so existing
-- rows ('active' / 'cancelled') stay valid.
alter table public.collaborative_trips drop constraint if exists collaborative_trips_status_check;
alter table public.collaborative_trips add constraint collaborative_trips_status_check
  check (status in ('active', 'live', 'completed', 'cancelled'));

-- set_trip_status gated the same vocabulary; widen it to match or the owner controls
-- built in Stage 5 would reject the new states.
create or replace function public.set_trip_status(p_trip uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('active', 'live', 'completed', 'cancelled') then
    raise exception 'bad status';
  end if;
  update public.collaborative_trips set status = p_status
   where id = p_trip and created_by = auth.uid();
end $$;
grant execute on function public.set_trip_status(uuid, text) to authenticated;

-- ============================================================================
-- 2) STOP STATE — the itinerary can now represent progress through itself.
-- ============================================================================
alter table public.trip_items add column if not exists state text not null default 'upcoming';
alter table public.trip_items drop constraint if exists trip_items_state_check;
alter table public.trip_items add constraint trip_items_state_check
  check (state in ('upcoming', 'current', 'completed', 'skipped'));

alter table public.trip_items add column if not exists arrived_at   timestamptz;
alter table public.trip_items add column if not exists completed_at timestamptz;
-- Server verdict, never client-set. Mirrors posts.verification.
alter table public.trip_items add column if not exists checkin_verified boolean not null default false;

create index if not exists trip_items_state_idx on public.trip_items (trip_id, state);

-- ============================================================================
-- 3) GUARD — a client cannot self-certify an arrival.
--    Same shape as posts_guard_verification: the trusted RPC opts a single write out.
-- ============================================================================
create or replace function public.trip_items_guard_checkin() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('purday.verified_write', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.checkin_verified := old.checkin_verified;
    new.arrived_at       := old.arrived_at;
  else
    new.checkin_verified := false;
    new.arrived_at       := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_trip_items_guard_checkin on public.trip_items;
create trigger trg_trip_items_guard_checkin before insert or update on public.trip_items
  for each row execute function public.trip_items_guard_checkin();

-- ============================================================================
-- 4) PARTICIPATION HELPER — one definition of "may drive this outing".
-- ============================================================================
create or replace function public.can_edit_trip(p_trip uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.trip_participants tp
     where tp.trip_id = p_trip and tp.user_id = p_user and tp.role in ('owner', 'editor')
  );
$$;
grant execute on function public.can_edit_trip(uuid, uuid) to authenticated;

-- ============================================================================
-- 5) LIFECYCLE RPCs
-- ============================================================================

-- Begin the outing. Marks the trip live and promotes the first stop to current.
create or replace function public.start_outing(p_trip uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_first uuid;
begin
  if not public.can_edit_trip(p_trip, auth.uid()) then raise exception 'not allowed'; end if;

  update public.collaborative_trips
     set status = 'live', started_at = coalesce(started_at, now())
   where id = p_trip and status in ('active', 'live');

  -- Only if nothing is already underway, so re-starting cannot rewind progress.
  if not exists (select 1 from public.trip_items where trip_id = p_trip and state <> 'upcoming') then
    select id into v_first from public.trip_items
      where trip_id = p_trip
      order by day_date nulls first, sort_order, created_at
      limit 1;
    if v_first is not null then
      update public.trip_items set state = 'current' where id = v_first;
    end if;
  end if;
end $$;
grant execute on function public.start_outing(uuid) to authenticated;

-- Promote the next upcoming stop to current. Internal helper used after complete/skip.
create or replace function public.advance_outing(p_trip uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_next uuid;
begin
  if exists (select 1 from public.trip_items where trip_id = p_trip and state = 'current') then
    return;   -- something is already underway
  end if;
  select id into v_next from public.trip_items
    where trip_id = p_trip and state = 'upcoming'
    order by day_date nulls first, sort_order, created_at
    limit 1;
  if v_next is not null then
    update public.trip_items set state = 'current' where id = v_next;
  end if;
end $$;

-- Check in at a stop. The ONLY path that can produce a verified arrival: the server
-- measures the distance from coordinates it then discards, exactly as
-- create_experience_post does. Checking in from anywhere is allowed and recorded —
-- it simply is not marked verified.
create or replace function public.check_in_stop(
  p_item uuid,
  p_lat  double precision default null,
  p_lng  double precision default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_trip uuid; v_target geography; v_verified boolean := false;
  c_radius_m constant integer := 300;   -- arrival, a little looser than a post's 250m
begin
  select ti.trip_id into v_trip from public.trip_items ti where ti.id = p_item;
  if v_trip is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;

  select coalesce(v.location, ev.location) into v_target
    from public.trip_items ti
    left join public.venues v  on v.id = ti.venue_id
    left join public.events e  on e.id = ti.event_id
    left join public.venues ev on ev.id = e.venue_id
   where ti.id = p_item;

  if p_lat is not null and p_lng is not null and v_target is not null then
    v_verified := st_dwithin(st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, v_target, c_radius_m);
  end if;

  perform set_config('purday.verified_write', 'on', true);
  update public.trip_items
     set state = case when state in ('upcoming', 'current') then 'current' else state end,
         arrived_at = coalesce(arrived_at, now()),
         checkin_verified = v_verified
   where id = p_item;
  perform set_config('purday.verified_write', 'off', true);

  return jsonb_build_object('verified', v_verified);
end $$;
grant execute on function public.check_in_stop(uuid, double precision, double precision) to authenticated;

-- Finish a stop and pull the next one forward.
create or replace function public.complete_stop(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from public.trip_items where id = p_item;
  if v_trip is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;

  update public.trip_items
     set state = 'completed', completed_at = coalesce(completed_at, now())
   where id = p_item;
  perform public.advance_outing(v_trip);
end $$;
grant execute on function public.complete_stop(uuid) to authenticated;

create or replace function public.skip_stop(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from public.trip_items where id = p_item;
  if v_trip is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;

  update public.trip_items set state = 'skipped' where id = p_item;
  perform public.advance_outing(v_trip);
end $$;
grant execute on function public.skip_stop(uuid) to authenticated;

-- End the outing. Anything still open is closed as skipped, so a finished outing never
-- leaves a stop stranded in 'current'.
create or replace function public.end_outing(p_trip uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit_trip(p_trip, auth.uid()) then raise exception 'not allowed'; end if;
  update public.trip_items set state = 'skipped'
   where trip_id = p_trip and state in ('current', 'upcoming');
  update public.collaborative_trips
     set status = 'completed', ended_at = coalesce(ended_at, now())
   where id = p_trip;

  -- Presence is meaningless once the outing is over, and leaving it behind is not
  -- merely untidy: the rows say "arrived" forever, so anyone reopening the finished
  -- outing would read a stale claim about where people were as though it were current.
  -- Ending the outing is the natural point to drop it.
  delete from public.trip_presence where trip_id = p_trip;
end $$;
grant execute on function public.end_outing(uuid) to authenticated;

-- ============================================================================
-- 6) GROUP PRESENCE — opt-in and coarse.
--    Deliberately NOT a location: a state word only. Nobody's position is shared,
--    so there is no coordinate here to leak even by accident.
--
--    Lifetime, stated precisely rather than as "self-expiring" (it does not expire
--    itself — there is no scheduler here, and claiming one would be a lie):
--      · end_outing() DELETES every presence row for the outing.
--      · deleting a trip or a user cascades the rows away.
--      · the read path additionally ignores rows older than a few hours, so an
--        abandoned session cannot keep asserting "arrived" indefinitely.
-- ============================================================================
create table if not exists public.trip_presence (
  trip_id    uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  state      text not null default 'offline'
             check (state in ('en_route', 'arrived', 'running_late', 'offline')),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

alter table public.trip_presence enable row level security;
-- Readable by anyone on the roster; writable only for yourself.
drop policy if exists "presence readable by participants" on public.trip_presence;
create policy "presence readable by participants" on public.trip_presence
  for select using (
    exists (select 1 from public.trip_participants tp
             where tp.trip_id = trip_presence.trip_id and tp.user_id = auth.uid())
  );
-- Writing presence requires BOTH being yourself and being on the roster.
--
-- The membership half is not redundant with set_trip_presence's own check: that RPC is
-- only one way in. PostgREST exposes the table directly, so `auth.uid() = user_id` alone
-- would let any signed-in user POST a presence row for ANY trip id they could guess —
-- they could not read it back, but every participant of that outing would see a stranger
-- appear in "where everyone is". The rule has to live on the table, not only in the RPC.
drop policy if exists "presence self write" on public.trip_presence;
create policy "presence self write" on public.trip_presence
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.trip_participants tp
                 where tp.trip_id = trip_presence.trip_id and tp.user_id = auth.uid())
  );
drop policy if exists "presence self update" on public.trip_presence;
create policy "presence self update" on public.trip_presence
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.trip_participants tp
                 where tp.trip_id = trip_presence.trip_id and tp.user_id = auth.uid())
  );
drop policy if exists "presence self delete" on public.trip_presence;
create policy "presence self delete" on public.trip_presence
  for delete using (auth.uid() = user_id);

create or replace function public.set_trip_presence(p_trip uuid, p_state text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_state not in ('en_route', 'arrived', 'running_late', 'offline') then
    raise exception 'bad presence state';
  end if;
  if not exists (select 1 from public.trip_participants tp
                  where tp.trip_id = p_trip and tp.user_id = auth.uid()) then
    raise exception 'not on this outing';
  end if;
  insert into public.trip_presence (trip_id, user_id, state, updated_at)
  values (p_trip, auth.uid(), p_state, now())
  on conflict (trip_id, user_id) do update set state = excluded.state, updated_at = now();
end $$;
grant execute on function public.set_trip_presence(uuid, text) to authenticated;

-- ============================================================================
-- 7) REALTIME — the live surfaces subscribe to these.
-- ============================================================================
do $$
begin
  begin execute 'alter publication supabase_realtime add table public.trip_presence';
  exception when duplicate_object then null; when undefined_object then null; end;

  -- collaborative_trips was NOT previously published: the 2026-07-03 realtime migration
  -- added trip_messages and trip_items only, because nothing about the trip ROW changed
  -- during a session. Live Outing Mode changes exactly that — start_outing and
  -- end_outing write status/started_at/ended_at on this table — so without it the person
  -- who did not press the button would sit on a stale screen until a manual refetch.
  begin execute 'alter publication supabase_realtime add table public.collaborative_trips';
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;
