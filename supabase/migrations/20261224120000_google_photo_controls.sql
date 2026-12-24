-- Google Places photos as a controlled fallback for venues with no photo of their own.
-- Only the place-photo edge function (service role) touches these. No Google content is
-- stored here: only counts. The photo URI and photo name are never written anywhere.

create table if not exists public.google_photo_config (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default false,      -- the kill switch
  daily_limit int not null default 100,        -- billable photo requests per UTC day
  monthly_limit int not null default 1000,     -- per UTC calendar month (1,000 = Google's free cap)
  card_width int not null default 640,
  gallery_width int not null default 1280,
  gallery_max int not null default 4,          -- photos a person can open on one venue page
  updated_at timestamptz not null default now()
);
insert into public.google_photo_config (id, enabled) values (1, true) on conflict (id) do nothing;

create table if not exists public.google_photo_usage (
  day date primary key,
  requests int not null default 0,   -- billable media requests made
  served int not null default 0,     -- returned a usable photo URI
  failed int not null default 0,     -- Google returned an error
  refused int not null default 0,    -- refused by the switch or a limit (not billed)
  no_photo int not null default 0    -- the place has no photos (free lookup only, not billed)
);

alter table public.google_photo_config enable row level security;
alter table public.google_photo_usage enable row level security;
revoke all on public.google_photo_config, public.google_photo_usage from anon, authenticated;

-- Reserves one billable request if the switch is on and both limits allow it.
-- Returns 'ok', 'disabled', 'daily_limit' or 'monthly_limit'.
create or replace function public.google_photo_take()
returns text language plpgsql security definer set search_path = public as $$
declare c public.google_photo_config; d int; m int; today date := (now() at time zone 'utc')::date;
begin
  perform pg_advisory_xact_lock(4404001);
  select * into c from public.google_photo_config where id = 1;
  if c is null or not c.enabled then
    insert into public.google_photo_usage (day, refused) values (today, 1) on conflict (day) do update set refused = google_photo_usage.refused + 1;
    return 'disabled';
  end if;
  select coalesce(requests, 0) into d from public.google_photo_usage where day = today;
  select coalesce(sum(requests), 0) into m from public.google_photo_usage where day >= date_trunc('month', today)::date;
  if coalesce(d, 0) >= c.daily_limit or m >= c.monthly_limit then
    insert into public.google_photo_usage (day, refused) values (today, 1) on conflict (day) do update set refused = google_photo_usage.refused + 1;
    return case when m >= c.monthly_limit then 'monthly_limit' else 'daily_limit' end;
  end if;
  insert into public.google_photo_usage (day, requests) values (today, 1) on conflict (day) do update set requests = google_photo_usage.requests + 1;
  return 'ok';
end $$;

-- Records the outcome: 'served', 'failed' or 'no_photo'.
create or replace function public.google_photo_note(p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'utc')::date;
begin
  insert into public.google_photo_usage (day) values (today) on conflict (day) do nothing;
  update public.google_photo_usage set
    served = served + (p_outcome = 'served')::int,
    failed = failed + (p_outcome = 'failed')::int,
    no_photo = no_photo + (p_outcome = 'no_photo')::int
  where day = today;
end $$;

revoke all on function public.google_photo_take() from public, anon, authenticated;
revoke all on function public.google_photo_note(text) from public, anon, authenticated;
grant execute on function public.google_photo_take() to service_role;
grant execute on function public.google_photo_note(text) to service_role;
