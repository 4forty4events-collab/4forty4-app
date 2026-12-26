-- Rollback for 20261228100000_event_evidence.sql. Run only with approval. No event is deleted. The
-- decision log is dropped: export public.event_decisions first. Redeploy the previous harvest-events.
begin;
update public.events e set source_name = b.source_name, organiser_id = b.organiser_id, organizer_id = b.organizer_id, booking_url = b.booking_url, contact_instagram = b.contact_instagram from public.event_attribution_before b where b.id = e.id;
drop table if exists public.event_attribution_before;
drop trigger if exists event_finds_history on public.event_finds; drop trigger if exists event_finds_edits on public.event_finds;
drop function if exists public.keep_find_history(); drop function if exists public.keep_find_edits();
drop function if exists public.event_report(integer); drop function if exists public.expire_finds();
drop function if exists public.publish_finds(uuid[], text);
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
drop function if exists public.hall_named(text, text, text); drop function if exists public.organiser_named(text, text); drop function if exists public.name_key(text);
drop table if exists public.event_decisions; drop table if exists public.agency_posts; -- export both first
delete from public.event_scans where action = 'collect';
alter table public.event_scans drop constraint if exists event_scans_action_check; alter table public.event_scans add constraint event_scans_action_check check (action in ('scan', 'refresh'));
alter table public.event_scans drop column if exists note;
delete from public.event_finds where evidence = 'post';
alter table public.event_finds drop constraint if exists event_finds_evidence_check; alter table public.event_finds add constraint event_finds_evidence_check check (evidence in ('structured', 'page', 'listing'));
update public.event_finds set state = 'pending' where state = 'expired'; -- the older queue hides finished ones by date
alter table public.event_finds drop constraint if exists event_finds_state_check;
alter table public.event_finds add constraint event_finds_state_check check (state in ('pending', 'published', 'rejected'));
alter table public.event_finds drop column if exists read_at, drop column if exists problems, drop column if exists corrections, drop column if exists quotes, drop column if exists extracted, drop column if exists parts, drop column if exists from_price, drop column if exists other_dates, drop column if exists touched, drop column if exists trip, drop column if exists posted_at, drop column if exists words;
drop index if exists public.events_source;
alter table public.events drop column if exists source_id, drop column if exists source_kind, drop column if exists organiser_name, drop column if exists booking_provider, drop column if exists from_price, drop column if exists other_dates, drop column if exists trip, drop column if exists posted_at;
drop index if exists public.organiser_instagram;
alter table public.organiser_directory drop column if exists page_hash, drop column if exists last_changed_at, drop column if exists email, drop column if exists watch, drop column if exists verification, drop column if exists confidence, drop column if exists found_via, drop column if exists about, drop column if exists posts_read_at, drop column if exists posts_tried_at, drop column if exists posts_next_at, drop column if exists posts_result, drop column if exists busy_until;
commit;
