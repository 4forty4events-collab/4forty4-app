-- When a screen breaks on somebody's phone, a count of it reaches us: which screen, which release, which browser, and the
-- browser's own sentence for the error. No person, account, address, text they typed or time of day: see lib/faults/describe.js.
-- The app filters first; this checks again, since anybody can call it. Rows go after 60 days.
begin;
create table public.app_faults (
  day date not null default (now() at time zone 'utc')::date,
  kind text not null check (kind in ('screen', 'app', 'start', 'quiet')),
  name text not null check (name ~ '^[A-Za-z]{3,30}$'),
  detail text not null check (length(detail) <= 160),
  place text not null default '' check (length(place) <= 260 and place ~ '^[A-Za-z0-9_:< -]*$'),
  screen text not null default '' check (screen ~ '^([A-Z][A-Za-z]{1,40})?$'),
  release text not null default '' check (release ~ '^([0-9a-f]{8})?$'),
  browser text not null default '' check (browser ~ '^[a-z]{0,10}( [a-z]{1,10}( [0-9]{1,4})?)?$'),
  times integer not null default 1,
  primary key (day, kind, name, detail, place, screen, release, browser)
);
alter table public.app_faults enable row level security;
revoke all on public.app_faults from public, anon, authenticated;
grant select on public.app_faults to authenticated;
grant all on public.app_faults to service_role;
create policy "faults: administrators" on public.app_faults for select to authenticated using (public.is_admin());

create function public.report_fault(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $f$
declare v_day date := (now() at time zone 'utc')::date; v_detail text := left(coalesce(p->>'detail', 'other'), 160);
begin
  -- Only sentences browsers write. A name in quotes must look like code, and nothing may look like an address, a link or an id.
  if v_detail !~ '^(other|a part of the app did not download|(Cannot|Can''t|can''t|undefined|null|Maximum|too much|Minified|Invalid|Rendered|Objects|The quota|out of memory|Out of memory|[A-Za-z_$][A-Za-z0-9_$.?]* is )[A-Za-z0-9_$.?''"#():, ]*)$'
     or v_detail ~ '@|//|[0-9a-f]{8}-|[0-9]{6}' then v_detail := 'other'; end if;
  delete from public.app_faults where day < v_day - 60;
  -- At most 300 different faults a day: a flood changes a number, it does not fill the table.
  if (select count(*) from public.app_faults where day = v_day) >= 300 then
    update public.app_faults set times = least(times + 1, 1000000) where day = v_day and kind = p->>'kind' and detail = v_detail and place = coalesce(p->>'place', '') and screen = coalesce(p->>'screen', '')
      and release = coalesce(p->>'release', '') and browser = coalesce(p->>'browser', '') and name = p->>'name';
    return;
  end if;
  insert into public.app_faults as f (day, kind, name, detail, place, screen, release, browser)
  values (v_day, p->>'kind', p->>'name', v_detail, coalesce(p->>'place', ''), coalesce(p->>'screen', ''), coalesce(p->>'release', ''), coalesce(p->>'browser', ''))
  on conflict on constraint app_faults_pkey do update set times = least(f.times + 1, 1000000);
exception when check_violation or not_null_violation then null; -- not from the app: dropped without a word
end $f$;
revoke all on function public.report_fault(jsonb) from public;
grant execute on function public.report_fault(jsonb) to anon, authenticated, service_role;
commit;
