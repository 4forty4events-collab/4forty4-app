-- PlanIt + Live Outing Mode completion.
--
-- PlanIt extends the EXISTING itinerary (collaborative_trips / trip_items). It is not a
-- second itinerary system: every stop is still a trip_items row, every live state change
-- still goes through the Stage 6 RPCs, and the AI curator still writes trip_messages.
--
--   trip_items.role          primary | must_visit | flexible | optional
--   trip_items.duration_mins user-set stay length (null = unknown, never assumed)
--   trip_items.est_cost      user-set per-person estimate, overrides the venue's price
--   trip_items.custom_place  a place the user typed in themselves. Never verifiable:
--                            check_in_stop has no trusted coordinate for it.
--   trip_items.state         + 'cancelled'
--   trip_item_alternatives   Plan B: backups attached to ONE stop
--   collaborative_trips.plan_version  bumped on every itinerary write, so a What-If
--                            scenario built on version N cannot be applied over N+1.
--
-- Live completion:
--   trip_presence.state      + walking, driving
--   posts.trip_item_id       a moment taken during a stop attaches to that stop
--   trip_messages            replies, pins, reactions, read markers; the chat becomes
--                            read-only once the outing is completed (it is the memory)
--
-- SECURITY CHANGE: trip_messages insert previously allowed ANY signed-in user to write
-- into a PUBLIC trip's chat without being on the roster. A live outing's chat is a group
-- conversation between people who are physically together; strangers writing into it is
-- a harassment vector. Insert now requires being a participant (visitors subscribe first).
--
-- APPLY VIA THE SQL EDITOR / MCP. Do NOT `db push` (history desynced). Idempotent.

-- ============================================================================
-- 1) STOP ROLES, DURATIONS, ESTIMATES, CUSTOM PLACES
-- ============================================================================
alter table public.trip_items add column if not exists role text not null default 'primary';
alter table public.trip_items drop constraint if exists trip_items_role_check;
alter table public.trip_items add constraint trip_items_role_check
  check (role in ('primary', 'must_visit', 'flexible', 'optional'));

alter table public.trip_items add column if not exists duration_mins integer;
alter table public.trip_items drop constraint if exists trip_items_duration_check;
alter table public.trip_items add constraint trip_items_duration_check
  check (duration_mins is null or duration_mins between 5 and 1440);

alter table public.trip_items add column if not exists est_cost numeric;
alter table public.trip_items drop constraint if exists trip_items_est_cost_check;
alter table public.trip_items add constraint trip_items_est_cost_check
  check (est_cost is null or est_cost >= 0);

alter table public.trip_items add column if not exists custom_place jsonb;
alter table public.trip_items drop constraint if exists trip_items_custom_place_check;
alter table public.trip_items add constraint trip_items_custom_place_check
  check (custom_place is null or (
    jsonb_typeof(custom_place) = 'object'
    and length(coalesce(custom_place->>'name', '')) between 1 and 120
    and length(custom_place::text) <= 2000
  ));

alter table public.trip_items drop constraint if exists trip_items_one_target;
alter table public.trip_items add constraint trip_items_one_target
  check (num_nonnulls(venue_id, event_id, custom_place) = 1);

alter table public.trip_items drop constraint if exists trip_items_state_check;
alter table public.trip_items add constraint trip_items_state_check
  check (state in ('upcoming', 'current', 'completed', 'skipped', 'cancelled'));

-- ============================================================================
-- 2) PLAN VERSION — scenario isolation
-- ============================================================================
alter table public.collaborative_trips add column if not exists plan_version integer not null default 0;

create or replace function public.bump_plan_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_trip uuid := coalesce(new.trip_id, old.trip_id);
begin
  update public.collaborative_trips set plan_version = plan_version + 1 where id = v_trip;
  if tg_op = 'UPDATE' and new.trip_id is distinct from old.trip_id then
    update public.collaborative_trips set plan_version = plan_version + 1 where id = old.trip_id;
  end if;
  return null;
end $$;
revoke execute on function public.bump_plan_version() from public, anon, authenticated;

drop trigger if exists trg_trip_items_plan_version on public.trip_items;
create trigger trg_trip_items_plan_version after insert or update or delete on public.trip_items
  for each row execute function public.bump_plan_version();

-- ============================================================================
-- 3) PLAN B — backups attached to a single stop
-- ============================================================================
create table if not exists public.trip_item_alternatives (
  id           uuid primary key default gen_random_uuid(),
  item_id      uuid not null references public.trip_items(id) on delete cascade,
  trip_id      uuid not null references public.collaborative_trips(id) on delete cascade,
  venue_id     uuid references public.venues(id) on delete cascade,
  event_id     uuid references public.events(id) on delete cascade,
  custom_place jsonb,
  rank         integer not null default 0,
  note         text check (note is null or length(note) <= 280),
  added_by     uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint trip_item_alternatives_one_target check (num_nonnulls(venue_id, event_id, custom_place) = 1),
  constraint trip_item_alternatives_custom_check check (custom_place is null or (
    jsonb_typeof(custom_place) = 'object' and length(coalesce(custom_place->>'name', '')) between 1 and 120
    and length(custom_place::text) <= 2000))
);
alter table public.trip_item_alternatives drop constraint if exists trip_item_alternatives_custom_check;
alter table public.trip_item_alternatives add constraint trip_item_alternatives_custom_check check (custom_place is null or (
    jsonb_typeof(custom_place) = 'object' and length(coalesce(custom_place->>'name', '')) between 1 and 120
    and length(custom_place::text) <= 2000));
create unique index if not exists trip_item_alt_venue_uq on public.trip_item_alternatives (item_id, venue_id) where venue_id is not null;
create unique index if not exists trip_item_alt_event_uq on public.trip_item_alternatives (item_id, event_id) where event_id is not null;
create index if not exists trip_item_alt_item_idx on public.trip_item_alternatives (item_id, rank);
create index if not exists trip_item_alt_trip_idx on public.trip_item_alternatives (trip_id);

-- trip_id is denormalised for RLS; the trigger makes it impossible to point a backup at
-- a stop in one trip while claiming another (an editor of trip A must not be able to
-- attach rows to trip B by lying about trip_id).
create or replace function public.trip_item_alt_fill_trip() returns trigger
language plpgsql set search_path = public as $$
begin
  select trip_id into new.trip_id from public.trip_items where id = new.item_id;
  if new.trip_id is null then raise exception 'no such stop'; end if;
  new.added_by := coalesce(new.added_by, auth.uid());
  return new;
end $$;
drop trigger if exists trg_trip_item_alt_fill on public.trip_item_alternatives;
create trigger trg_trip_item_alt_fill before insert or update of item_id on public.trip_item_alternatives
  for each row execute function public.trip_item_alt_fill_trip();

alter table public.trip_item_alternatives enable row level security;
drop policy if exists "alts read" on public.trip_item_alternatives;
create policy "alts read" on public.trip_item_alternatives
  for select using (public.is_trip_participant(trip_id) or public.is_trip_public(trip_id));
drop policy if exists "alts editor write" on public.trip_item_alternatives;
create policy "alts editor write" on public.trip_item_alternatives
  for all using (public.is_trip_editor(trip_id)) with check (public.is_trip_editor(trip_id));

-- ============================================================================
-- 4) QUICK SWITCH — atomic swap of a stop's target with one of its backups
-- ============================================================================
-- The stop keeps its position, time, role, duration and note: only WHAT it is changes.
-- A completed stop cannot be switched (what happened, happened). A check-in recorded
-- against the old place is cleared, because it was a claim about a different venue.
create or replace function public.switch_trip_item(p_item uuid, p_alt uuid, p_keep_original boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare it public.trip_items; alt public.trip_item_alternatives;
begin
  select * into it from public.trip_items where id = p_item for update;
  if it.id is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(it.trip_id, auth.uid()) then raise exception 'not allowed'; end if;
  if it.state = 'completed' then raise exception 'a completed stop cannot be switched'; end if;

  select * into alt from public.trip_item_alternatives where id = p_alt and item_id = p_item for update;
  if alt.id is null then raise exception 'that backup does not belong to this stop'; end if;

  if p_keep_original then
    insert into public.trip_item_alternatives (item_id, trip_id, venue_id, event_id, custom_place, rank, added_by)
    values (it.id, it.trip_id, it.venue_id, it.event_id, it.custom_place, alt.rank, auth.uid())
    on conflict do nothing;
  end if;
  delete from public.trip_item_alternatives where id = alt.id;

  perform set_config('purday.verified_write', 'on', true);
  update public.trip_items
     set venue_id = alt.venue_id, event_id = alt.event_id, custom_place = alt.custom_place,
         -- the old estimate was for the old place; a custom backup brings its own
         est_cost = case when alt.custom_place ? 'est_cost' then (alt.custom_place->>'est_cost')::numeric end,
         arrived_at = null, checkin_verified = false
   where id = it.id;
  perform set_config('purday.verified_write', 'off', true);

  return jsonb_build_object('item', it.id, 'kept_original', p_keep_original);
end $$;
revoke execute on function public.switch_trip_item(uuid, uuid, boolean) from public, anon;
grant execute on function public.switch_trip_item(uuid, uuid, boolean) to authenticated;

-- ============================================================================
-- 5) STOP LIFECYCLE ADDITIONS — cancel and reopen
-- ============================================================================
create or replace function public.cancel_stop(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid; v_state text;
begin
  select trip_id, state into v_trip, v_state from public.trip_items where id = p_item for update;
  if v_trip is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;
  if v_state = 'completed' then raise exception 'a completed stop stays completed'; end if;
  update public.trip_items set state = 'cancelled' where id = p_item;
  if v_state = 'current' then perform public.advance_outing(v_trip); end if;
end $$;
revoke execute on function public.cancel_stop(uuid) from public, anon;
grant execute on function public.cancel_stop(uuid) to authenticated;

-- Undo a skip/cancel. Never touches a completed stop.
create or replace function public.reopen_stop(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid; v_state text;
begin
  select trip_id, state into v_trip, v_state from public.trip_items where id = p_item for update;
  if v_trip is null then raise exception 'no such stop'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;
  if v_state not in ('skipped', 'cancelled') then raise exception 'only a skipped or cancelled stop can be reopened'; end if;
  update public.trip_items set state = 'upcoming' where id = p_item;
  if exists (select 1 from public.collaborative_trips where id = v_trip and status = 'live') then
    perform public.advance_outing(v_trip);
  end if;
end $$;
revoke execute on function public.reopen_stop(uuid) from public, anon;
grant execute on function public.reopen_stop(uuid) to authenticated;

-- advance_outing is an internal helper; it was never meant to be client-callable.
revoke execute on function public.advance_outing(uuid) from public, anon, authenticated;

-- ============================================================================
-- 6) APPLY A WHAT-IF SCENARIO — all-or-nothing, version-checked
-- ============================================================================
-- p_ops is an array of operations the client previewed:
--   {"op":"set_time","item":uuid,"time":"HH:MM"|null}
--   {"op":"set_role","item":uuid,"role":text}
--   {"op":"set_duration","item":uuid,"mins":int|null}
--   {"op":"set_cost","item":uuid,"cost":num|null}
--   {"op":"move","item":uuid,"sort":int,"day":date|null}
--   {"op":"remove","item":uuid,"confirm_must_visit":bool}
--   {"op":"switch","item":uuid,"alt":uuid,"keep":bool}
--   {"op":"skip","item":uuid}
--   {"op":"add","kind":"venue"|"event","id":uuid,"sort":int,"day":date|null,"time":text|null,"role":text}
-- If the itinerary changed since the scenario was built (plan_version mismatch), the
-- whole thing is refused: a scenario must never overwrite edits it did not see.
create or replace function public.apply_plan_changes(p_trip uuid, p_base_version integer, p_ops jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_ver integer; op jsonb; it public.trip_items; v_kind text; v_new integer;
begin
  if not public.can_edit_trip(p_trip, auth.uid()) then raise exception 'not allowed'; end if;
  select plan_version into v_ver from public.collaborative_trips where id = p_trip for update;
  if v_ver is null then raise exception 'no such outing'; end if;
  if v_ver <> p_base_version then raise exception 'stale scenario: the plan changed since this was previewed'; end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) = 0 then raise exception 'no changes'; end if;
  if jsonb_array_length(p_ops) > 50 then raise exception 'too many changes'; end if;

  for op in select * from jsonb_array_elements(p_ops) loop
    v_kind := op->>'op';
    if v_kind <> 'add' then
      select * into it from public.trip_items where id = (op->>'item')::uuid and trip_id = p_trip for update;
      if it.id is null then raise exception 'a stop in this scenario no longer exists'; end if;
    end if;

    if v_kind = 'set_time' then
      if op->>'time' is not null and op->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad time'; end if;
      update public.trip_items set start_time = op->>'time' where id = it.id;
    elsif v_kind = 'set_role' then
      update public.trip_items set role = op->>'role' where id = it.id;
    elsif v_kind = 'set_duration' then
      update public.trip_items set duration_mins = (op->>'mins')::int where id = it.id;
    elsif v_kind = 'set_cost' then
      update public.trip_items set est_cost = (op->>'cost')::numeric where id = it.id;
    elsif v_kind = 'move' then
      update public.trip_items set sort_order = (op->>'sort')::int,
             day_date = case when op ? 'day' then (op->>'day')::date else day_date end
       where id = it.id;
    elsif v_kind = 'remove' then
      if it.state = 'completed' then raise exception 'a completed stop cannot be removed by a scenario'; end if;
      if it.role = 'must_visit' and coalesce((op->>'confirm_must_visit')::boolean, false) = false then
        raise exception 'removing a must-visit stop needs explicit confirmation';
      end if;
      delete from public.trip_items where id = it.id;
    elsif v_kind = 'skip' then
      if it.state = 'completed' then raise exception 'a completed stop stays completed'; end if;
      update public.trip_items set state = 'skipped' where id = it.id;
    elsif v_kind = 'switch' then
      perform public.switch_trip_item(it.id, (op->>'alt')::uuid, coalesce((op->>'keep')::boolean, true));
    elsif v_kind = 'add' then
      if (op->>'kind') not in ('venue', 'event', 'custom') then raise exception 'bad kind'; end if;
      if op->>'time' is not null and op->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'bad time'; end if;
      insert into public.trip_items (trip_id, venue_id, event_id, custom_place, sort_order, day_date, start_time, role, added_by)
      values (p_trip,
              case when op->>'kind' = 'venue' then (op->>'id')::uuid end,
              case when op->>'kind' = 'event' then (op->>'id')::uuid end,
              case when op->>'kind' = 'custom' then op->'place' end,
              coalesce((op->>'sort')::int, 0),
              (op->>'day')::date,
              op->>'time',
              coalesce(op->>'role', 'primary'),
              auth.uid());
    else
      raise exception 'unknown change: %', v_kind;
    end if;
  end loop;

  if exists (select 1 from public.collaborative_trips where id = p_trip and status = 'live') then
    perform public.advance_outing(p_trip);
  end if;
  select plan_version into v_new from public.collaborative_trips where id = p_trip;
  return v_new;
end $$;
revoke execute on function public.apply_plan_changes(uuid, integer, jsonb) from public, anon;
grant execute on function public.apply_plan_changes(uuid, integer, jsonb) to authenticated;

-- ============================================================================
-- 7) CHECK-IN: a custom (user-typed) place is never verifiable.
--    check_in_stop already resolves the target from venues/events only, so a custom
--    stop has v_target = null and can never be marked verified. Nothing to change —
--    stated here so the guarantee is on the record.
-- ============================================================================

-- ============================================================================
-- 8) PRESENCE — walking and driving
-- ============================================================================
alter table public.trip_presence drop constraint if exists trip_presence_state_check;
alter table public.trip_presence add constraint trip_presence_state_check
  check (state in ('en_route', 'walking', 'driving', 'arrived', 'running_late', 'offline'));

create or replace function public.set_trip_presence(p_trip uuid, p_state text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_state not in ('en_route', 'walking', 'driving', 'arrived', 'running_late', 'offline') then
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
revoke execute on function public.set_trip_presence(uuid, text) from public, anon;
grant execute on function public.set_trip_presence(uuid, text) to authenticated;

-- ============================================================================
-- 9) MOMENTS ATTACH TO THE STOP THEY WERE TAKEN AT
-- ============================================================================
alter table public.posts add column if not exists trip_item_id uuid references public.trip_items(id) on delete set null;
create index if not exists posts_trip_item_idx on public.posts (trip_item_id) where trip_item_id is not null;

create or replace function public.posts_guard_trip_item() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.trip_item_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.trip_item_id is not distinct from old.trip_item_id then return new; end if;
  if not exists (
    select 1 from public.trip_items ti
      join public.trip_participants tp on tp.trip_id = ti.trip_id and tp.user_id = new.user_id
     where ti.id = new.trip_item_id
  ) then
    raise exception 'that stop is not on an outing you are part of';
  end if;
  -- The post's trip follows the stop's trip; they can never disagree.
  select trip_id into new.trip_id from public.trip_items where id = new.trip_item_id;
  return new;
end $$;
drop trigger if exists trg_posts_guard_trip_item on public.posts;
create trigger trg_posts_guard_trip_item before insert or update of trip_item_id on public.posts
  for each row execute function public.posts_guard_trip_item();

-- ============================================================================
-- 10) OUTING CHAT — replies, pins, reactions, read markers, read-only after the end
-- ============================================================================
alter table public.trip_messages add column if not exists reply_to uuid references public.trip_messages(id) on delete set null;
alter table public.trip_messages add column if not exists pinned_at timestamptz;
alter table public.trip_messages add column if not exists pinned_by uuid references auth.users(id) on delete set null;
create index if not exists trip_messages_trip_created_idx on public.trip_messages (trip_id, created_at desc);
create index if not exists trip_messages_pinned_idx on public.trip_messages (trip_id) where pinned_at is not null;

drop policy if exists "trip_messages insert own" on public.trip_messages;
create policy "trip_messages insert own" on public.trip_messages
  for insert with check (
    public.is_trip_participant(trip_id)
    and user_id = auth.uid()
    and is_ai_response = false
    and not exists (select 1 from public.collaborative_trips ct where ct.id = trip_id and ct.status = 'completed')
  );

-- A shared location is a precise coordinate. It may only be sent into a PRIVATE outing,
-- where the read policy limits it to the roster; on a public outing the chat is readable
-- by anyone, so the share is refused rather than published.
create or replace function public.trip_messages_guard_payload() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_ai_response then return new; end if;
  if new.payload is not null and new.payload->>'type' = 'location' then
    if exists (select 1 from public.collaborative_trips where id = new.trip_id and is_public) then
      raise exception 'location can only be shared in a private outing';
    end if;
  end if;
  if new.reply_to is not null and not exists (
    select 1 from public.trip_messages m where m.id = new.reply_to and m.trip_id = new.trip_id) then
    raise exception 'reply target is not in this chat';
  end if;
  -- pins are set only through pin_trip_message
  if tg_op = 'INSERT' then new.pinned_at := null; new.pinned_by := null; end if;
  return new;
end $$;
drop trigger if exists trg_trip_messages_guard_payload on public.trip_messages;
create trigger trg_trip_messages_guard_payload before insert on public.trip_messages
  for each row execute function public.trip_messages_guard_payload();

create or replace function public.pin_trip_message(p_message uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid;
begin
  select trip_id into v_trip from public.trip_messages where id = p_message;
  if v_trip is null then raise exception 'no such message'; end if;
  if not public.can_edit_trip(v_trip, auth.uid()) then raise exception 'not allowed'; end if;
  update public.trip_messages
     set pinned_at = case when p_pin then now() end,
         pinned_by = case when p_pin then auth.uid() end
   where id = p_message;
end $$;
revoke execute on function public.pin_trip_message(uuid, boolean) from public, anon;
grant execute on function public.pin_trip_message(uuid, boolean) to authenticated;

create table if not exists public.trip_message_reactions (
  message_id uuid not null references public.trip_messages(id) on delete cascade,
  trip_id    uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  emoji      text not null check (emoji in ('👍', '❤️', '😂', '😮', '🙏', '🔥')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index if not exists trip_message_reactions_trip_idx on public.trip_message_reactions (trip_id);

create or replace function public.trip_reaction_fill_trip() returns trigger
language plpgsql set search_path = public as $$
begin
  select trip_id into new.trip_id from public.trip_messages where id = new.message_id;
  if new.trip_id is null then raise exception 'no such message'; end if;
  return new;
end $$;
drop trigger if exists trg_trip_reaction_fill on public.trip_message_reactions;
create trigger trg_trip_reaction_fill before insert on public.trip_message_reactions
  for each row execute function public.trip_reaction_fill_trip();

alter table public.trip_message_reactions enable row level security;
drop policy if exists "reactions read" on public.trip_message_reactions;
create policy "reactions read" on public.trip_message_reactions
  for select using (public.is_trip_participant(trip_id) and not (user_id = any (public.blocked_user_ids())));
drop policy if exists "reactions self insert" on public.trip_message_reactions;
create policy "reactions self insert" on public.trip_message_reactions
  for insert with check (user_id = auth.uid() and public.is_trip_participant(trip_id));
drop policy if exists "reactions self delete" on public.trip_message_reactions;
create policy "reactions self delete" on public.trip_message_reactions
  for delete using (user_id = auth.uid());

-- Read markers: one row per person per outing. "Seen by" is derived from these.
create table if not exists public.trip_chat_reads (
  trip_id      uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
alter table public.trip_chat_reads enable row level security;
drop policy if exists "reads participants" on public.trip_chat_reads;
create policy "reads participants" on public.trip_chat_reads
  for select using (public.is_trip_participant(trip_id));
drop policy if exists "reads self upsert" on public.trip_chat_reads;
create policy "reads self upsert" on public.trip_chat_reads
  for insert with check (user_id = auth.uid() and public.is_trip_participant(trip_id));
drop policy if exists "reads self update" on public.trip_chat_reads;
create policy "reads self update" on public.trip_chat_reads
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_trip_participant(trip_id));

do $$
begin
  begin execute 'alter publication supabase_realtime add table public.trip_item_alternatives';
  exception when duplicate_object then null; when undefined_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.trip_message_reactions';
  exception when duplicate_object then null; when undefined_object then null; end;
  begin execute 'alter publication supabase_realtime add table public.trip_chat_reads';
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;
-- A moment captured during a stop attaches to that stop. Owner-only; the
-- posts_guard_trip_item trigger still refuses a stop on an outing you are not part of,
-- and sets the post's trip from the stop so the two can never disagree.
create or replace function public.attach_post_to_stop(p_post uuid, p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.posts where id = p_post and user_id = auth.uid()) then
    raise exception 'not your post';
  end if;
  update public.posts set trip_item_id = p_item where id = p_post;
end $$;
revoke execute on function public.attach_post_to_stop(uuid, uuid) from public, anon;
grant execute on function public.attach_post_to_stop(uuid, uuid) to authenticated;
