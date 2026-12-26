-- NOT APPLIED to production. Requires 20261227100000_event_watch.sql.
--
-- What we know about an event, how we know it, and who decided.
--   events           who organises it, where Purday found it and where to book are three things now:
--                    organiser_name/organiser_id, source_name/source_id/source_kind, booking_provider/
--                    booking_url. Plus from_price ("from 24 000 DA") and other_dates (same trip, later).
--   event_finds      the evidence: when the item's own page was read, the words on it (quotes), what
--                    the reader first took (extracted), what was corrected and why, open problems,
--                    and the fields a person has edited, which a later scan leaves alone
--   event_decisions  every step of every find, append-only: nobody can edit or erase it
--   publish_finds()  refuses anything with an open problem unless a person gives a reason; the
--                    scheduled run can never publish one. A hall is matched to a listing we have.
--   agency_posts     every post read from an agency, once, and what it was taken for
--   expire_finds()   finds whose last day is over leave the queue as "expired" (nothing is deleted)
--   event_report()   new, updated, expired, rejected, waiting; what is coming up; ailing sources
-- Existing events keep their content. Their source and organiser are only sorted into the right
-- columns; what stood there before is kept in event_attribution_before for the rollback.
-- Both switches stay off. Deploy harvest-events after it. Safe with the older web app.
-- Rollback: supabase/rollbacks/20261228100000_event_evidence.rollback.sql
begin;

alter table public.events
  add column if not exists source_id uuid references public.organiser_directory(id) on delete set null,
  add column if not exists source_kind text check (source_kind in ('organiser', 'directory', 'ticketing')),
  add column if not exists organiser_name text,
  add column if not exists booking_provider text,
  add column if not exists from_price boolean not null default false,
  add column if not exists other_dates date[] not null default '{}',
  add column if not exists trip jsonb not null default '{}' check (jsonb_typeof(trip) = 'object'), -- an outing's own facts: departure, distance, difficulty, what's included...
  add column if not exists posted_at timestamptz; -- when the organiser announced it
create index if not exists events_source on public.events (source_id) where source_id is not null;

alter table public.organiser_directory add column if not exists page_hash text, add column if not exists last_changed_at timestamptz,
  add column if not exists email text,
  add column if not exists watch boolean not null default false,      -- its posts are checked on schedule, once the schedule is on
  add column if not exists verification text not null default 'unchecked' check (verification in ('unchecked', 'likely', 'confirmed')),
  add column if not exists confidence numeric check (confidence between 0 and 1),
  add column if not exists found_via text,                              -- how we came to know it
  add column if not exists about text,                                  -- admin note
  add column if not exists posts_read_at timestamptz,                   -- last time its posts were read successfully
  add column if not exists posts_tried_at timestamptz,
  add column if not exists posts_next_at timestamptz,
  add column if not exists posts_result text,
  add column if not exists busy_until timestamptz;                      -- one collection at a time
create unique index if not exists organiser_instagram on public.organiser_directory (market, instagram) where instagram is not null; -- one agency, one record

-- Every post an agency's collection has read, what it was taken for, and the find it led to.
-- Admins only. Text and link; no pictures, no comments, no followers.
create table if not exists public.agency_posts (
  id uuid primary key default gen_random_uuid(),
  organiser_id uuid not null references public.organiser_directory(id) on delete cascade,
  url text not null unique check (url ~ '^https://'),
  posted_at timestamptz,
  caption text not null default '' check (length(caption) <= 6000),
  caption_hash text not null,
  kind text not null check (kind in ('excursion', 'several', 'general', 'irrelevant')),
  why text,
  outcome text check (outcome in ('new', 'updated', 'duplicate', 'expired', 'cancelled')),
  find_id uuid references public.event_finds(id) on delete set null,
  via text not null check (via in ('graph', 'apify', 'pasted')),
  first_read_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  edits integer not null default 0 -- times its text had changed when read again
);
create index if not exists agency_posts_org on public.agency_posts (organiser_id, posted_at desc);
alter table public.agency_posts enable row level security;
revoke all on public.agency_posts from anon, authenticated; grant select on public.agency_posts to authenticated; grant all on public.agency_posts to service_role;
drop policy if exists "agency posts admin" on public.agency_posts;
create policy "agency posts admin" on public.agency_posts for select using (public.is_admin());
alter table public.event_scans drop constraint if exists event_scans_action_check;
alter table public.event_scans add constraint event_scans_action_check check (action in ('scan', 'refresh', 'collect'));
alter table public.event_scans add column if not exists note text;

alter table public.event_finds
  add column if not exists read_at timestamptz,
  add column if not exists problems text[] not null default '{}',
  add column if not exists corrections jsonb not null default '[]',
  add column if not exists quotes jsonb not null default '{}',
  add column if not exists extracted jsonb,
  add column if not exists parts jsonb not null default '[]',
  add column if not exists from_price boolean not null default false,
  add column if not exists other_dates date[] not null default '{}',
  add column if not exists touched text[] not null default '{}',
  add column if not exists trip jsonb not null default '{}' check (jsonb_typeof(trip) = 'object'),
  add column if not exists posted_at timestamptz,
  add column if not exists words text; -- the organiser's own text, as posted
alter table public.event_finds drop constraint if exists event_finds_evidence_check;
alter table public.event_finds add constraint event_finds_evidence_check check (evidence in ('structured', 'page', 'listing', 'post'));
alter table public.event_finds drop constraint if exists event_finds_state_check;
alter table public.event_finds add constraint event_finds_state_check check (state in ('pending', 'published', 'rejected', 'expired'));

create table if not exists public.event_decisions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_user uuid,                -- null = the reader itself
  find_id uuid not null,       -- plain ids: the record outlives the row
  event_id uuid,
  source_url text not null,
  start_date date not null,
  action text not null check (action in ('found', 'reread', 'edited', 'published', 'updated', 'rejected', 'restored', 'expired', 'removed')),
  changes jsonb not null default '{}', -- field: [before, after]
  problems text[] not null default '{}',
  reason text
);
create index if not exists event_decisions_find on public.event_decisions (find_id, id);
alter table public.event_decisions enable row level security;
revoke all on public.event_decisions from anon, authenticated, service_role;
grant select on public.event_decisions to authenticated, service_role;
drop policy if exists "event decisions admin" on public.event_decisions;
create policy "event decisions admin" on public.event_decisions for select using (public.is_admin());

create or replace function public.keep_find_history() returns trigger language plpgsql security definer set search_path = public as $$
declare v_new jsonb; v_old jsonb; v_diff jsonb := '{}'; v_what text; k text;
  c_facts constant text[] := array['title','description','category','start_date','end_date','start_time','end_time','city','destination','place','address','price','currency','host_name','event_status','from_price','other_dates','trip'];
begin
  if tg_op = 'DELETE' then
    insert into public.event_decisions (by_user, find_id, event_id, source_url, start_date, action, problems, reason) values (auth.uid(), old.id, old.event_id, old.source_url, old.start_date, 'removed', old.problems, nullif(current_setting('purday.reason', true), ''));
    return old;
  end if;
  v_new := to_jsonb(new);
  if tg_op = 'INSERT' then
    insert into public.event_decisions (by_user, find_id, event_id, source_url, start_date, action, changes, problems) values (auth.uid(), new.id, new.event_id, new.source_url, new.start_date, 'found', jsonb_build_object('extracted', new.extracted, 'corrections', new.corrections), new.problems);
    return new;
  end if;
  v_old := to_jsonb(old);
  foreach k in array c_facts loop if v_old -> k is distinct from v_new -> k then v_diff := v_diff || jsonb_build_object(k, jsonb_build_array(v_old -> k, v_new -> k)); end if; end loop;
  v_what := case when old.state is distinct from new.state then case new.state when 'published' then case when old.event_id is null then 'published' else 'updated' end when 'rejected' then 'rejected' when 'expired' then 'expired' else case when auth.uid() is null then 'reread' else 'restored' end end
                 when v_diff <> '{}' then case when auth.uid() is null or new.read_at is distinct from old.read_at then 'reread' else 'edited' end end;
  if v_what is not null then
    insert into public.event_decisions (by_user, find_id, event_id, source_url, start_date, action, changes, problems, reason) values (auth.uid(), new.id, new.event_id, new.source_url, new.start_date, v_what, v_diff, new.problems, nullif(current_setting('purday.reason', true), ''));
  end if;
  return new;
end $$;
revoke all on function public.keep_find_history() from public, anon, authenticated;
drop trigger if exists event_finds_history on public.event_finds;
create trigger event_finds_history after insert or update or delete on public.event_finds for each row execute function public.keep_find_history();

-- What a person typed stays typed: the reader's next visit skips those fields.
create or replace function public.keep_find_edits() returns trigger language plpgsql set search_path = public as $$
declare k text;
begin
  if auth.role() = 'authenticated' and new.read_at is not distinct from old.read_at then
    foreach k in array array['title','description','category','start_time','end_time','end_date','city','destination','place','address','price','currency','host_name','trip'] loop
      if to_jsonb(old) -> k is distinct from to_jsonb(new) -> k and not k = any (new.touched) then new.touched := new.touched || k; end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists event_finds_edits on public.event_finds;
create trigger event_finds_edits before update on public.event_finds for each row execute function public.keep_find_edits();

create or replace function public.name_key(p text) returns text language sql stable set search_path = public as $$ select nullif(regexp_replace(public.f_unaccent(lower(coalesce(p, ''))), '[^[:alnum:]]+', '', 'g'), '') $$;
-- The organiser of that name, when there is exactly one. A directory or a ticket shop is never one.
create or replace function public.organiser_named(p_market text, p_name text) returns uuid language sql stable set search_path = public as $$
  select case when count(*) = 1 then (array_agg(id))[1] end from public.organiser_directory where market = p_market and kind not in ('listing', 'ticketing') and status <> 'hidden' and public.name_key(name) = public.name_key(p_name) and public.name_key(p_name) is not null $$;
-- The hall of that name in that town: "Salle Ahmed Bey, Constantine" is "Salle Ahmed Bey". A listing people can open comes first.
create or replace function public.hall_named(p_market text, p_place text, p_city text) returns uuid language sql stable set search_path = public as $$
  with k as (select public.name_key(p_place) as whole, public.name_key(regexp_replace(p_place, '\s*,[^,]*$', '')) as short, public.name_key(case when p_city = 'Algiers' then 'Alger' else p_city end) as town)
  select v.id from public.venues v, k where v.market = p_market and (p_city is null or v.city is null or public.name_key(v.city) in (public.name_key(p_city), k.town))
    and (public.name_key(v.name) = k.whole or (k.short <> k.whole and public.name_key(v.name) = k.short) or public.name_key(v.name) = k.whole || k.town)
  order by v.is_stub, public.name_key(v.name) = k.whole desc, v.created_at limit 1 $$;
revoke all on function public.organiser_named(text, text), public.hall_named(text, text, text) from public, anon, authenticated;
grant execute on function public.organiser_named(text, text), public.hall_named(text, text, text) to service_role;

drop function if exists public.publish_finds(uuid[]);
create or replace function public.publish_finds(p_items uuid[], p_reason text default null) returns table (item uuid, result text, event uuid)
language plpgsql security definer set search_path = public as $$
declare i public.event_finds; o public.organiser_directory; v_start timestamptz; v_end timestamptz; v_id uuid; v_new boolean; v_venue uuid; v_alone boolean := false; v_kind text; v_who text; v_org uuid; v_today date := (now() at time zone 'Africa/Algiers')::date;
begin
  if not public.is_admin() then
    -- the scheduled run may publish only when the owner has said so, and only what is certain
    v_alone := coalesce(auth.role() = 'service_role', false) and exists (select 1 from public.harvest_settings where enabled and auto_publish);
    if not v_alone then raise exception 'Admin only.' using errcode = '42501'; end if;
  end if;
  if coalesce(array_length(p_items, 1), 0) > 100 then raise exception 'At most 100 at a time.' using errcode = '22023'; end if;
  perform set_config('purday.reason', coalesce(nullif(btrim(p_reason), ''), ''), true); -- kept with the decision
  for i in select * from public.event_finds h where h.id = any (p_items) order by h.start_date for update loop
    item := i.id; event := null;
    if i.state = 'published' then result := 'already'; event := i.event_id; return next; continue; end if;
    if i.state = 'rejected' then result := 'rejected'; return next; continue; end if;
    if coalesce(i.end_date, i.start_date) < v_today or i.state = 'expired' then result := 'over'; return next; continue; end if;
    if v_alone and (cardinality(i.problems) > 0 or i.evidence = 'post' or i.read_at is null or i.read_at < now() - interval '3 days' or coalesce(i.end_date, i.start_date) <= v_today) then result := 'needs_person'; return next; continue; end if;
    -- Something on the page is unclear, or nobody opened it: a person may still publish, but says why.
    if (cardinality(i.problems) > 0 or i.level = 'low') and nullif(btrim(p_reason), '') is null then result := 'needs_reason'; return next; continue; end if;
    if v_alone and (i.level is distinct from 'high' or i.audience is not null or i.verdict not in ('new', 'updated')) then result := 'needs_person'; return next; continue; end if;
    if i.event_status in ('cancelled', 'postponed') and i.event_id is null then result := i.event_status; return next; continue; end if;
    select * into o from public.organiser_directory where id = i.organiser_id; -- the site it was found on
    v_kind := case o.kind when 'listing' then 'directory' when 'ticketing' then 'ticketing' else 'organiser' end;
    v_who := coalesce(nullif(btrim(i.host_name), ''), case when v_kind = 'organiser' then o.name end); -- a directory never organises
    v_org := case when i.host_name is null and v_kind = 'organiser' then o.id else public.organiser_named(i.market, i.host_name) end;
    v_start := (i.start_date + coalesce(i.start_time, '00:00')::time) at time zone 'Africa/Algiers';
    v_end := case when i.end_date is not null and i.end_date > i.start_date then (i.end_date + 1)::timestamp at time zone 'Africa/Algiers'
                  when i.end_time is not null and i.start_time is not null then public.event_end_from(i.start_date, i.start_time::time, null, i.end_time, 'Africa/Algiers') end;
    v_venue := null;
    if nullif(btrim(i.place), '') is not null then -- a known place, else its name alone (hidden from Discover), as publish_event does
      -- a hall of that name in another town is another hall
      v_venue := public.hall_named(i.market, i.place, i.city);
      if v_venue is null and i.event_id is null then insert into public.venues (name, market, category, tags, is_stub, city, address) values (btrim(i.place), i.market, 'other', '{}', true, i.city, i.address) returning id into v_venue; end if;
    end if;
    if i.event_id is not null then -- changed since it was published
      -- A post like "Annulée" says one thing. What it leaves out stays as the earlier post gave it.
      if i.evidence = 'post' then
        select case when i.start_time is null and e.start_time_known then (i.start_date + (e.start_time at time zone 'Africa/Algiers')::time) at time zone 'Africa/Algiers' else v_start end,
               case when i.end_date is null and i.end_time is null and e.end_time is not null then e.end_time + (((i.start_date + (e.start_time at time zone 'Africa/Algiers')::time) at time zone 'Africa/Algiers') - e.start_time) else v_end end
          into v_start, v_end from public.events e where e.id = i.event_id;
      end if;
      update public.events e set title = case when i.evidence = 'post' and not 'title' = any (i.touched) then e.title else i.title end, start_time = v_start, end_time = v_end, start_time_known = i.start_time is not null or (i.evidence = 'post' and e.start_time_known), duration_days = case when i.evidence = 'post' and i.end_date is null then e.duration_days else coalesce(i.end_date - i.start_date + 1, 1) end,
             price = coalesce(i.price, e.price), currency = coalesce(i.currency, e.currency), price_dzd = case when i.currency = 'DZD' and i.price is not null then i.price else e.price_dzd end, status = i.event_status, last_verified_at = i.last_seen, source_misses = 0,
             trip = e.trip || i.trip, posted_at = coalesce(i.posted_at, e.posted_at), source_url = case when i.evidence = 'post' then i.source_url else e.source_url end,
             from_price = i.from_price, other_dates = i.other_dates, source_id = o.id, source_kind = v_kind, source_name = o.name, organiser_name = coalesce(v_who, e.organiser_name), organiser_id = v_org
       where e.id = i.event_id returning e.id into v_id;
      v_new := false;
    else
      insert into public.events (created_by, title, description, category, start_time, end_time, start_time_known, duration_days, price, currency, price_dzd, is_free, city, destination, venue_id, market,
                                 source_url, source_name, organiser_id, organizer_id, booking_url, booking_provider, status, last_verified_at, contact_instagram, tags,
                                 source_id, source_kind, organiser_name, from_price, other_dates, trip, posted_at, contact_phone)
      values (auth.uid(), i.title, i.description, i.category, v_start, v_end, i.start_time is not null, coalesce(i.end_date - i.start_date + 1, 1), i.price, i.currency, case when i.currency = 'DZD' then i.price end,
              coalesce(i.price = 0, false), i.city, i.destination, v_venue, i.market, i.source_url, o.name, v_org, case when v_org = o.id then o.organizer_id end,
              case when i.evidence = 'post' then i.trip ->> 'booking_url' when v_kind <> 'directory' then i.source_url end, case when v_kind = 'ticketing' then o.name end, i.event_status, i.last_seen,
              case when v_org = o.id then o.instagram end, '{}',
              o.id, v_kind, v_who, i.from_price, i.other_dates, i.trip, i.posted_at, i.trip -> 'phones' ->> 0)
      on conflict (source_url, start_time) where source_url is not null do update set last_verified_at = excluded.last_verified_at, status = excluded.status, organiser_id = coalesce(events.organiser_id, excluded.organiser_id)
      returning events.id, (xmax = 0) into v_id, v_new;
    end if;
    update public.event_finds set state = 'published', event_id = v_id, reviewed_by = auth.uid(), reviewed_at = now() where id = i.id;
    result := case when v_new then 'published' else 'updated' end; event := v_id; return next;
  end loop;
end $$;
revoke all on function public.publish_finds(uuid[], text) from public, anon;
grant execute on function public.publish_finds(uuid[], text) to authenticated, service_role;


create or replace function public.expire_finds() returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() and coalesce(auth.role(), '') <> 'service_role' then raise exception 'Admin only.' using errcode = '42501'; end if;
  update public.event_finds set state = 'expired' where state = 'pending' and coalesce(end_date, start_date) < (now() at time zone 'Africa/Algiers')::date;
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.expire_finds() from public, anon;
grant execute on function public.expire_finds() to authenticated, service_role;

create or replace function public.event_report(p_days integer default 7) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90)); v_today date := (now() at time zone 'Africa/Algiers')::date;
begin
  if not public.is_admin() then raise exception 'Admin only.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'since', v_from,
    'done', (select coalesce(jsonb_object_agg(action, n), '{}') from (select action, count(distinct find_id) n from public.event_decisions where at >= v_from group by 1) x),
    'waiting', (select jsonb_build_object('ready', count(*) filter (where cardinality(problems) = 0 and level = 'high' and verdict in ('new', 'updated') and audience is null), 'check', count(*) filter (where verdict <> 'duplicate' and audience is null and not (cardinality(problems) = 0 and level = 'high' and verdict in ('new', 'updated'))), 'duplicate', count(*) filter (where verdict = 'duplicate'), 'other', count(*) filter (where verdict <> 'duplicate' and audience is not null)) from public.event_finds where state = 'pending' and coalesce(end_date, start_date) >= v_today),
    'problems', (select coalesce(jsonb_object_agg(p, n), '{}') from (select p, count(*) n from public.event_finds, unnest(problems) p where state = 'pending' and coalesce(end_date, start_date) >= v_today group by 1) x),
    'ahead', (select coalesce(jsonb_agg(jsonb_build_object('week', w, 'events', n) order by w), '[]') from (select date_trunc('week', greatest(start_time, now()) at time zone 'Africa/Algiers')::date w, count(*) n from public.events where visible_until > now() and start_time < now() + interval '8 weeks' and status in ('scheduled', 'sold_out') group by 1) x),
    'live', (select jsonb_build_object('events', count(*), 'sources', count(distinct source_id), 'from_directories', count(*) filter (where source_kind = 'directory'), 'last_day_within_week', count(*) filter (where visible_until < now() + interval '7 days'), 'date_unsure', count(*) filter (where source_misses >= 3)) from public.events where visible_until > now()),
    'agencies', (select jsonb_build_object('known', count(*), 'instagram', count(instagram), 'facebook', count(facebook), 'watched', count(*) filter (where watch), 'read', count(*) filter (where posts_read_at >= v_from), 'failing', count(*) filter (where posts_tried_at > coalesce(posts_read_at, '-infinity'))) from public.organiser_directory where kind in ('agency', 'club', 'association') and status <> 'hidden'),
    'posts', (select coalesce(jsonb_object_agg(k, n), '{}') from (select coalesce(outcome, kind) k, count(*) n from public.agency_posts where last_read_at >= v_from group by 1) x),
    'outings_ahead', (select count(*) from public.events where visible_until > now() and category = 'tourism'),
    'sources', (select jsonb_build_object('readable', count(*) filter (where website is not null), 'read', count(*) filter (where last_checked_at >= v_from), 'failing', count(*) filter (where fails >= 3), 'changed', count(*) filter (where last_changed_at >= v_from), 'never', count(*) filter (where website is not null and last_checked_at is null)) from public.organiser_directory where status <> 'hidden'));
end $$;
revoke all on function public.event_report(integer) from public, anon;
grant execute on function public.event_report(integer) to authenticated;

-- Events already public: the same facts, sorted into the right columns. Kept as they were for the way back.
create table if not exists public.event_attribution_before as
  select e.id, e.source_name, e.organiser_id, e.organizer_id, e.booking_url, e.contact_instagram from public.events e where exists (select 1 from public.event_finds h where h.event_id = e.id);
alter table public.event_attribution_before enable row level security;
revoke all on public.event_attribution_before from anon, authenticated;
update public.events e set source_id = o.id, source_name = o.name, source_kind = x.kind, organiser_name = x.who, organiser_id = x.org,
       organizer_id = case when x.org = o.id then e.organizer_id end, contact_instagram = case when x.org = o.id then e.contact_instagram end,
       booking_url = case when x.kind <> 'directory' then e.booking_url end, booking_provider = case when x.kind = 'ticketing' then o.name end
  from public.event_finds h join public.organiser_directory o on o.id = h.organiser_id,
  lateral (select case o.kind when 'listing' then 'directory' when 'ticketing' then 'ticketing' else 'organiser' end as kind, coalesce(nullif(btrim(h.host_name), ''), case when o.kind not in ('listing', 'ticketing') then o.name end) as who,
                  case when h.host_name is null and o.kind not in ('listing', 'ticketing') then o.id else public.organiser_named(h.market, h.host_name) end as org) x
 where h.event_id = e.id;
commit;
