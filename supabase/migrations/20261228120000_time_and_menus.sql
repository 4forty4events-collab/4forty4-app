-- NOT APPLIED to production. Independent of 20261228100000, safe with the older web app.
--
-- venues.moments     what a place is like at different times, each statement with its source:
--                    { "kind": "lounge", "rooftop": true, "view": "sea", "live_music": true, "lit": true,
--                      "setting": "indoor", "best": ["evening", "night"],
--                      "why": [{ "field": "rooftop", "from": "https://...", "said": "...", "on": "2026-12-26", "sure": 0.9 }] }
--                    A field without a "why" is refused: nothing here may be made up.
-- venues.menu_*      where a menu came from, when it was read, how sure we are
-- venue_menu_history the menu that a newer one replaced
-- premium_drops      an Exclusive can point at the real place or event it is about
-- Rollback: supabase/rollbacks/20261228120000_time_and_menus.rollback.sql
begin;
create or replace function public.moments_ok(m jsonb) returns boolean language sql immutable set search_path = public as $$
  select m is null or (jsonb_typeof(m) = 'object' and not exists (
    select 1 from jsonb_object_keys(m) k where k <> 'why' and (k not in ('kind', 'rooftop', 'view', 'live_music', 'lit', 'setting', 'best', 'breakfast', 'late_food')
      or not exists (select 1 from jsonb_array_elements(coalesce(m -> 'why', '[]')) w where w ->> 'field' = k and coalesce(w ->> 'from', '') <> '' and coalesce(w ->> 'on', '') ~ '^\d{4}-\d\d-\d\d$')))) $$;
alter table public.venues
  add column if not exists moments jsonb,
  add column if not exists menu_source text check (menu_source in ('own_site', 'own_pdf', 'own_social', 'listing', 'typed')),
  add column if not exists menu_checked_at timestamptz,
  add column if not exists menu_confidence numeric check (menu_confidence between 0 and 1);
alter table public.venues drop constraint if exists venues_moments_ok; alter table public.venues add constraint venues_moments_ok check (public.moments_ok(moments));

create table if not exists public.venue_menu_history (id bigint generated always as identity primary key, venue_id uuid not null references public.venues(id) on delete cascade, menu jsonb not null, menu_url text, menu_source text, checked_at timestamptz, replaced_at timestamptz not null default now());
create index if not exists venue_menu_history_venue on public.venue_menu_history (venue_id, id desc);
alter table public.venue_menu_history enable row level security; revoke all on public.venue_menu_history from anon, authenticated; grant select on public.venue_menu_history to authenticated;
drop policy if exists "menu history admin" on public.venue_menu_history; create policy "menu history admin" on public.venue_menu_history for select using (public.is_admin());
create or replace function public.keep_old_menu() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.menu is not null and jsonb_typeof(old.menu) = 'array' and jsonb_array_length(old.menu) > 0 and new.menu is distinct from old.menu then
    insert into public.venue_menu_history (venue_id, menu, menu_url, menu_source, checked_at) values (old.id, old.menu, old.menu_url, old.menu_source, old.menu_checked_at);
  end if;
  return new;
end $$;
revoke all on function public.keep_old_menu() from public, anon, authenticated;
drop trigger if exists venues_keep_old_menu on public.venues; create trigger venues_keep_old_menu before update of menu on public.venues for each row execute function public.keep_old_menu();

alter table public.premium_drops add column if not exists venue_id uuid references public.venues(id) on delete set null, add column if not exists event_id uuid references public.events(id) on delete set null;
create or replace function public.link_drop(p_id uuid, p_venue uuid, p_event uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.premium_drops set venue_id = p_venue, event_id = p_event where id = p_id; if not found then raise exception 'NOT_FOUND'; end if;
end $$;
revoke all on function public.link_drop(uuid, uuid, uuid) from public, anon; grant execute on function public.link_drop(uuid, uuid, uuid) to authenticated;
commit;
