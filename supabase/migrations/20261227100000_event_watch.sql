-- NOT APPLIED to production. Requires 20261226130000_organisers_and_harvest.sql.
--
-- Keeping the programme full and true without somebody pressing Scan.
--   organiser_directory  when each source is next due, how often it has failed or been quiet, and
--                        where in Algeria its own site says it runs trips to
--   event_finds          how sure we are (confidence, level, reasons), who it is for (audience:
--                        trade, academic, film, online, abroad, programme; null = everybody), address
--   events.source_misses readings in a row in which the source page no longer gave the date
--   harvest_settings     two switches, both OFF: scheduled reading, and publishing without a person
--   publish_finds()      same workflow; a hall is matched within its own town; the scheduled run
--                        may publish only high-confidence finds, only when the owner allows it
--   cron purday-find-events  every 20 minutes, does nothing at all while the switch is off
-- Nothing changes for visitors when this is applied. Deploy harvest-events after it.
-- Rollback: supabase/rollbacks/20261227100000_event_watch.rollback.sql
begin;

alter table public.organiser_directory
  add column if not exists fails integer not null default 0,
  add column if not exists quiet integer not null default 0,
  add column if not exists next_check_at timestamptz,
  -- places in Algeria their own site sells trips to; empty = not read or none found
  add column if not exists trips_to text[] not null default '{}';
create index if not exists organiser_due on public.organiser_directory (next_check_at nulls first) where website is not null and status <> 'hidden';

alter table public.event_finds
  add column if not exists address text,
  add column if not exists audience text check (audience in ('trade', 'academic', 'programme', 'film', 'online', 'abroad')),
  add column if not exists confidence numeric check (confidence between 0 and 1),
  add column if not exists level text check (level in ('high', 'medium', 'low')),
  add column if not exists reasons text[] not null default '{}';

alter table public.events add column if not exists source_misses integer not null default 0;
comment on column public.events.source_misses is 'Readings in a row in which the source page no longer gave this date. The app asks people to check from 3.';

create table if not exists public.harvest_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  auto_publish boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.harvest_settings (id) values (true) on conflict do nothing;
alter table public.harvest_settings enable row level security;
revoke all on public.harvest_settings from anon, authenticated;
grant select, update on public.harvest_settings to authenticated;
grant all on public.harvest_settings to service_role;
drop policy if exists "harvest settings admin" on public.harvest_settings;
create policy "harvest settings admin" on public.harvest_settings for select using (public.is_admin());
drop policy if exists "harvest settings admin edit" on public.harvest_settings;
create policy "harvest settings admin edit" on public.harvest_settings for update using (public.is_admin()) with check (public.is_admin());

create or replace function public.publish_finds(p_items uuid[]) returns table (item uuid, result text, event uuid)
language plpgsql security definer set search_path = public as $$
declare i public.event_finds; o public.organiser_directory; v_start timestamptz; v_end timestamptz; v_id uuid; v_new boolean; v_venue uuid; v_alone boolean := false;
begin
  if not public.is_admin() then
    -- the scheduled run may publish only when the owner has said so, and only what is certain
    v_alone := coalesce(auth.role() = 'service_role', false) and exists (select 1 from public.harvest_settings where enabled and auto_publish);
    if not v_alone then raise exception 'Admin only.' using errcode = '42501'; end if;
  end if;
  if coalesce(array_length(p_items, 1), 0) > 100 then raise exception 'At most 100 at a time.' using errcode = '22023'; end if;
  for i in select * from public.event_finds h where h.id = any (p_items) order by h.start_date for update loop
    item := i.id; event := null;
    if i.state = 'published' then result := 'already'; event := i.event_id; return next; continue; end if;
    if i.state = 'rejected' then result := 'rejected'; return next; continue; end if;
    if v_alone and (i.level is distinct from 'high' or i.audience is not null or i.verdict not in ('new', 'updated')) then result := 'needs_person'; return next; continue; end if;
    if coalesce(i.end_date, i.start_date) < (now() at time zone 'Africa/Algiers')::date then result := 'over'; return next; continue; end if;
    if i.event_status in ('cancelled', 'postponed') and i.event_id is null then result := i.event_status; return next; continue; end if;
    select * into o from public.organiser_directory where id = i.organiser_id;
    v_start := (i.start_date + coalesce(i.start_time, '00:00')::time) at time zone 'Africa/Algiers';
    v_end := case when i.end_date is not null and i.end_date > i.start_date then (i.end_date + 1)::timestamp at time zone 'Africa/Algiers'
                  when i.end_time is not null and i.start_time is not null then public.event_end_from(i.start_date, i.start_time::time, null, i.end_time, 'Africa/Algiers') end;
    v_venue := null;
    if nullif(btrim(i.place), '') is not null then -- a known place, else its name alone (hidden from Discover), as publish_event does
      -- a hall of that name in another town is another hall
      select v.id into v_venue from public.venues v where v.market = i.market and lower(btrim(v.name)) = lower(btrim(i.place)) and (i.city is null or v.city is null or lower(v.city) = lower(i.city)) order by v.is_stub limit 1;
      if v_venue is null and i.event_id is null then insert into public.venues (name, market, category, tags, is_stub, city, address) values (btrim(i.place), i.market, 'other', '{}', true, i.city, i.address) returning id into v_venue; end if;
    end if;
    if i.event_id is not null then -- changed since it was published
      update public.events e set title = i.title, start_time = v_start, end_time = v_end, start_time_known = i.start_time is not null, duration_days = coalesce(i.end_date - i.start_date + 1, 1),
             price = coalesce(i.price, e.price), currency = coalesce(i.currency, e.currency), price_dzd = case when i.currency = 'DZD' then i.price else e.price_dzd end, status = i.event_status, last_verified_at = i.last_seen, source_misses = 0
       where e.id = i.event_id returning e.id into v_id;
      v_new := false;
    else
      insert into public.events (created_by, title, description, category, start_time, end_time, start_time_known, duration_days, price, currency, price_dzd, is_free, city, destination, venue_id, market,
                                 source_url, source_name, organiser_id, organizer_id, booking_url, status, last_verified_at, contact_instagram, tags)
      values (auth.uid(), i.title, i.description, i.category, v_start, v_end, i.start_time is not null, coalesce(i.end_date - i.start_date + 1, 1), i.price, i.currency, case when i.currency = 'DZD' then i.price end,
              coalesce(i.price = 0, false), i.city, i.destination, v_venue, i.market, i.source_url, coalesce(i.host_name, o.name), o.id, o.organizer_id, i.source_url, i.event_status, i.last_seen,
              case when i.host_name is null then o.instagram end, '{}')
      on conflict (source_url, start_time) where source_url is not null do update set last_verified_at = excluded.last_verified_at, status = excluded.status, organiser_id = coalesce(events.organiser_id, excluded.organiser_id)
      returning events.id, (xmax = 0) into v_id, v_new;
    end if;
    update public.event_finds set state = 'published', event_id = v_id, reviewed_by = auth.uid(), reviewed_at = now() where id = i.id;
    result := case when v_new then 'published' else 'updated' end; event := v_id; return next;
  end loop;
end $$;
revoke all on function public.publish_finds(uuid[]) from public, anon;
grant execute on function public.publish_finds(uuid[]) to authenticated, service_role;

-- The same secret and pattern as purday-run-schedulers. No request leaves while the switch is off.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule('purday-find-events', '7,27,47 * * * *', $job$
      select net.http_post(
        url := 'https://xgdhicsuzhizfptcusat.supabase.co/functions/v1/harvest-events',
        headers := jsonb_build_object('content-type', 'application/json', 'x-scheduler-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'scheduler_secret')),
        body := '{"action":"due"}'::jsonb, timeout_milliseconds := 140000)
      where exists (select 1 from public.harvest_settings where enabled);
    $job$);
  end if;
end $$;
commit;
