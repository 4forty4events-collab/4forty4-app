-- NOT APPLIED to production. Requires 20261226100000_event_lifecycle.sql.
--
-- Organisers are not places. A directory of who puts things on (agencies, venues that
-- programme, ticket sellers, associations, clubs), kept apart from venues, with where each
-- fact came from; and the workflow that finds their events: scan -> review -> publish.
--   organiser_directory   one row per organiser, however many branches or accounts it has
--   event_scans / items  every scan and everything it found, with a verdict. Admin only.
--   publish_finds()     the only way an item becomes an event: chosen by an admin, checked
--                         again, idempotent (same page + same start = the same event)
-- Travel agencies stop being suggested among places to go (they stay in search and here).
-- Rollback: supabase/rollbacks/20261226130000_organisers_and_harvest.rollback.sql
begin;

create table public.organiser_directory (
  id uuid primary key default gen_random_uuid(),
  market text not null default 'DZ' check (market in ('DZ', 'ZW')),
  name text not null check (length(btrim(name)) between 2 and 160),
  kind text not null default 'other' check (kind in ('agency', 'venue', 'ticketing', 'association', 'club', 'promoter', 'public_body', 'fair', 'listing', 'other')),
  event_types text[] not null default '{}',
  city text,
  instagram text check (instagram is null or instagram ~ '^[a-z0-9._]{1,40}$'),
  facebook text check (facebook is null or facebook ~ '^https://'),
  website text check (website is null or website ~ '^https?://'),
  -- pages to scan; the website itself when empty
  scan_urls text[] not null default '{}',
  phone text,
  venue_ids uuid[] not null default '{}',
  organizer_id uuid references public.organizers(id) on delete set null, -- once its owner claims it
  status text not null default 'unverified' check (status in ('listed', 'unverified', 'hidden')),
  sources jsonb not null default '[]',
  last_checked_at timestamptz,
  last_result text,
  created_at timestamptz not null default now()
);
create unique index organiser_instagram_uniq on public.organiser_directory (market, instagram) where instagram is not null;
create or replace function public.site_key(p text) returns text language sql immutable as $$
  select nullif(lower(regexp_replace(regexp_replace(p, '^https?://(www\.)?', ''), '[/?#:].*$', '')), '') $$;
-- social and link pages are shared by thousands: only a site of its own identifies someone
create unique index organiser_site_uniq on public.organiser_directory (market, public.site_key(website))
  where website is not null and public.site_key(website) !~ '(facebook|instagram|linktr|google|wixsite|blogspot|wordpress|tiktok|youtube|wa\.me|business\.site)';
create index organiser_market_name on public.organiser_directory (market, status, name);

alter table public.events add column if not exists organiser_id uuid references public.organiser_directory(id) on delete set null;
create index events_organiser on public.events (organiser_id) where organiser_id is not null;

create table public.event_scans (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('scan', 'refresh')),
  started_by uuid references auth.users(id) on delete set null,
  organisers integer not null default 0,
  counts jsonb not null default '{}',
  failures jsonb not null default '[]',
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create table public.event_finds (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.event_scans(id) on delete set null,
  organiser_id uuid not null references public.organiser_directory(id) on delete cascade,
  market text not null default 'DZ',
  source_url text not null,
  title text not null,
  description text,
  category text not null default 'culture',
  start_date date not null,
  end_date date,
  start_time text check (start_time is null or start_time ~ '^\d\d:\d\d$'),
  end_time text check (end_time is null or end_time ~ '^\d\d:\d\d$'), -- same night only
  city text,
  destination text,
  place text,
  price numeric,
  currency text check (currency is null or currency in ('DZD', 'USD')),
  host_name text,        -- who runs it, when the source is a ticket seller or listing site
  event_status text not null default 'scheduled' check (event_status in ('scheduled', 'cancelled', 'postponed', 'sold_out')),
  evidence text not null check (evidence in ('structured', 'page', 'listing')),
  verdict text not null check (verdict in ('new', 'updated', 'duplicate', 'conflict')),
  notes text[] not null default '{}',
  event_id uuid references public.events(id) on delete set null,
  state text not null default 'pending' check (state in ('pending', 'published', 'rejected')),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  unique (source_url, start_date)
);
create index event_finds_state on public.event_finds (market, state, start_date);

alter table public.organiser_directory enable row level security;
alter table public.event_scans enable row level security;
alter table public.event_finds enable row level security;
revoke all on public.organiser_directory, public.event_scans, public.event_finds from anon, authenticated;
grant select on public.organiser_directory to anon, authenticated;
grant insert, update on public.organiser_directory to authenticated;
grant select, update on public.event_finds to authenticated;
grant select on public.event_scans to authenticated;
grant all on public.organiser_directory, public.event_scans, public.event_finds to service_role;
drop policy if exists "organisers read" on public.organiser_directory;
create policy "organisers read" on public.organiser_directory for select using (status = 'listed' or public.is_admin());
drop policy if exists "organisers admin add" on public.organiser_directory;
create policy "organisers admin add" on public.organiser_directory for insert with check (public.is_admin());
drop policy if exists "organisers admin edit" on public.organiser_directory;
create policy "organisers admin edit" on public.organiser_directory for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "event finds admin" on public.event_finds;
create policy "event finds admin" on public.event_finds for select using (public.is_admin());
drop policy if exists "event finds admin edit" on public.event_finds;
create policy "event finds admin edit" on public.event_finds for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists "event scans admin" on public.event_scans;
create policy "event scans admin" on public.event_scans for select using (public.is_admin());

-- Publish the chosen items. Returns one row per item: what happened, in words the screen shows.
create or replace function public.publish_finds(p_items uuid[]) returns table (item uuid, result text, event uuid)
language plpgsql security definer set search_path = public as $$
declare i public.event_finds; o public.organiser_directory; v_start timestamptz; v_end timestamptz; v_id uuid; v_new boolean; v_venue uuid;
begin
  if not public.is_admin() then raise exception 'Admin only.' using errcode = '42501'; end if;
  if coalesce(array_length(p_items, 1), 0) > 100 then raise exception 'At most 100 at a time.' using errcode = '22023'; end if;
  for i in select * from public.event_finds h where h.id = any (p_items) order by h.start_date for update loop
    item := i.id; event := null;
    if i.state = 'published' then result := 'already'; event := i.event_id; return next; continue; end if;
    if i.state = 'rejected' then result := 'rejected'; return next; continue; end if;
    if coalesce(i.end_date, i.start_date) < (now() at time zone 'Africa/Algiers')::date then result := 'over'; return next; continue; end if;
    if i.event_status in ('cancelled', 'postponed') and i.event_id is null then result := i.event_status; return next; continue; end if;
    select * into o from public.organiser_directory where id = i.organiser_id;
    v_start := (i.start_date + coalesce(i.start_time, '00:00')::time) at time zone 'Africa/Algiers';
    v_end := case when i.end_date is not null and i.end_date > i.start_date then (i.end_date + 1)::timestamp at time zone 'Africa/Algiers'
                  when i.end_time is not null and i.start_time is not null then public.event_end_from(i.start_date, i.start_time::time, null, i.end_time, 'Africa/Algiers') end;
    v_venue := null;
    if nullif(btrim(i.place), '') is not null then -- a known place, else its name alone (hidden from Discover), as publish_event does
      select v.id into v_venue from public.venues v where v.market = i.market and lower(btrim(v.name)) = lower(btrim(i.place)) order by v.is_stub limit 1;
      if v_venue is null and i.event_id is null then insert into public.venues (name, market, category, tags, is_stub) values (btrim(i.place), i.market, 'other', '{}', true) returning id into v_venue; end if;
    end if;
    if i.event_id is not null then -- changed since it was published
      update public.events e set title = i.title, start_time = v_start, end_time = v_end, start_time_known = i.start_time is not null, duration_days = coalesce(i.end_date - i.start_date + 1, 1),
             price = coalesce(i.price, e.price), currency = coalesce(i.currency, e.currency), price_dzd = case when i.currency = 'DZD' then i.price else e.price_dzd end, status = i.event_status, last_verified_at = i.last_seen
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
grant execute on function public.publish_finds(uuid[]) to authenticated;

-- One rule for "is this a place to suggest?" in recommendations too (discover() has it already).
do $$
declare d text := pg_get_functiondef((select oid from pg_proc where proname = 'recommend_for_user' and pronamespace = 'public'::regnamespace));
begin
  if d not like '%v.category is distinct from ''travel''%' then
    if position('and v.is_stub = false' in d) = 0 then raise exception 'recommend_for_user has changed: review before applying'; end if;
    execute replace(d, 'and v.is_stub = false', 'and v.is_stub = false and v.category is distinct from ''travel''');
  end if;
end $$;
commit;
