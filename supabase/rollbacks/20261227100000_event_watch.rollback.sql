-- Rollback for 20261227100000_event_watch.sql. Run only with approval. Events stay as they are;
-- confidence, audience and check schedules are lost. Redeploy the previous harvest-events too.
begin;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'purday-find-events') then perform cron.unschedule('purday-find-events'); end if; end $$;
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
revoke execute on function public.publish_finds(uuid[]) from service_role;
drop table if exists public.harvest_settings;
alter table public.events drop column if exists source_misses;
alter table public.event_finds drop column if exists address, drop column if exists audience, drop column if exists confidence, drop column if exists level, drop column if exists reasons;
drop index if exists public.organiser_due;
alter table public.organiser_directory drop column if exists fails, drop column if exists quiet, drop column if exists next_check_at, drop column if exists trips_to;
commit;
