-- Outing shortlist: decide where to go without a long chat. Anyone on an outing can
-- propose a real place or event; everyone on it votes yes or no with one tap; the list
-- ranks itself. An editor then adds the winner to the plan (existing trip_items flow).
-- Additive only: two new tables, nothing existing is changed.
create table if not exists public.trip_candidates (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.collaborative_trips(id) on delete cascade,
  venue_id    uuid references public.venues(id) on delete cascade,
  event_id    uuid references public.events(id) on delete cascade,
  note        text check (note is null or length(btrim(note)) between 1 and 140),
  proposed_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  check ((venue_id is null) <> (event_id is null))
);
-- One proposal per place per outing.
create unique index if not exists trip_candidates_venue_uq on public.trip_candidates (trip_id, venue_id) where venue_id is not null;
create unique index if not exists trip_candidates_event_uq on public.trip_candidates (trip_id, event_id) where event_id is not null;
create index if not exists trip_candidates_trip_idx on public.trip_candidates (trip_id, created_at);

create table if not exists public.trip_candidate_votes (
  candidate_id uuid not null references public.trip_candidates(id) on delete cascade,
  trip_id      uuid not null references public.collaborative_trips(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  value        smallint not null check (value in (-1, 1)),
  updated_at   timestamptz not null default now(),
  primary key (candidate_id, user_id)
);
create index if not exists trip_candidate_votes_trip_idx on public.trip_candidate_votes (trip_id);

-- A vote's trip_id must be its candidate's trip (it exists for RLS and realtime filters).
create or replace function public.trip_vote_set_trip() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select c.trip_id into new.trip_id from public.trip_candidates c where c.id = new.candidate_id;
  if new.trip_id is null then raise exception 'unknown candidate'; end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.trip_vote_set_trip() from public, anon, authenticated;
drop trigger if exists trip_candidate_votes_set_trip on public.trip_candidate_votes;
create trigger trip_candidate_votes_set_trip
  before insert or update on public.trip_candidate_votes
  for each row execute function public.trip_vote_set_trip();

alter table public.trip_candidates enable row level security;
alter table public.trip_candidate_votes enable row level security;

-- Only people on the outing see its shortlist and votes.
drop policy if exists "trip_candidates read" on public.trip_candidates;
create policy "trip_candidates read" on public.trip_candidates
  for select using (public.is_trip_participant(trip_id));
-- Any participant can propose, as themselves.
drop policy if exists "trip_candidates insert" on public.trip_candidates;
create policy "trip_candidates insert" on public.trip_candidates
  for insert with check (proposed_by = auth.uid() and public.is_trip_participant(trip_id));
-- The proposer or an editor can withdraw a proposal.
drop policy if exists "trip_candidates delete" on public.trip_candidates;
create policy "trip_candidates delete" on public.trip_candidates
  for delete using (proposed_by = auth.uid() or public.is_trip_editor(trip_id));

drop policy if exists "trip_candidate_votes read" on public.trip_candidate_votes;
create policy "trip_candidate_votes read" on public.trip_candidate_votes
  for select using (public.is_trip_participant(trip_id));
-- Vote only as yourself, only on outings you're on. (trip_id is set by the trigger
-- from the candidate before this check runs.)
drop policy if exists "trip_candidate_votes insert" on public.trip_candidate_votes;
create policy "trip_candidate_votes insert" on public.trip_candidate_votes
  for insert with check (user_id = auth.uid() and public.is_trip_participant(trip_id));
drop policy if exists "trip_candidate_votes update" on public.trip_candidate_votes;
create policy "trip_candidate_votes update" on public.trip_candidate_votes
  for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_trip_participant(trip_id));
drop policy if exists "trip_candidate_votes delete" on public.trip_candidate_votes;
create policy "trip_candidate_votes delete" on public.trip_candidate_votes
  for delete using (user_id = auth.uid());

grant select, insert, delete on public.trip_candidates to authenticated;
grant select, insert, update, delete on public.trip_candidate_votes to authenticated;

-- Live updates in the workspace.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_candidates') then
    alter publication supabase_realtime add table public.trip_candidates;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_candidate_votes') then
    alter publication supabase_realtime add table public.trip_candidate_votes;
  end if;
end $$;
