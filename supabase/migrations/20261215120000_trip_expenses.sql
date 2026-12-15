-- Outing money: who paid for what, and who owes whom. A record, not a payment — nothing
-- here moves money (no gateway). Amounts are integer minor units in the outing's
-- currency. Additive only.

create table if not exists public.trip_expenses (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.collaborative_trips(id) on delete cascade,
  title        text not null check (length(btrim(title)) between 1 and 80),
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 100000000000),
  currency     text not null check (currency ~ '^[A-Z]{3}$'),
  paid_by      uuid not null references auth.users(id) on delete cascade,
  split_among  uuid[] not null check (cardinality(split_among) between 1 and 50),
  trip_item_id uuid references public.trip_items(id) on delete set null,
  created_by   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists trip_expenses_trip_idx on public.trip_expenses (trip_id, created_at);

alter table public.trip_expenses enable row level security;

-- Everyone on the outing (and only them) sees its money.
drop policy if exists "trip_expenses read" on public.trip_expenses;
create policy "trip_expenses read" on public.trip_expenses
  for select using (public.is_trip_participant(trip_id));

-- Any participant can record an expense, as themselves, for people on the outing.
drop policy if exists "trip_expenses insert" on public.trip_expenses;
create policy "trip_expenses insert" on public.trip_expenses
  for insert with check (
    created_by = auth.uid()
    and public.is_trip_participant(trip_id)
    and public.is_trip_participant(trip_id, paid_by)
    and not exists (
      select 1 from unnest(split_among) u(uid)
      where not public.is_trip_participant(trip_id, u.uid)
    )
  );

-- The person who recorded it, or an outing editor, can remove it. No edits in place:
-- delete and re-add keeps the record honest and simple.
drop policy if exists "trip_expenses delete" on public.trip_expenses;
create policy "trip_expenses delete" on public.trip_expenses
  for delete using (created_by = auth.uid() or public.is_trip_editor(trip_id));

grant select, insert, delete on public.trip_expenses to authenticated;

-- Live updates for the workspace's Money tab.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_expenses') then
    alter publication supabase_realtime add table public.trip_expenses;
  end if;
end $$;
