-- LOCAL STACK ONLY. The four tables that predate supabase/migrations/ (made by hand in the
-- first weeks of the project), in the shape they had BEFORE the first migration, written
-- from the repo: the migrations that alter them, the functions that insert into them, and
-- supabase/tests/isolated/scaffold.sql. Structure only. Nothing here came from a
-- production connection and there are no rows.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text not null,
  full_name text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select using (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  description text,
  address text,
  city text default 'Algiers',
  latitude double precision,
  longitude double precision,
  price_level integer,
  rating numeric,
  cover_image_url text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz default now()
);
alter table public.venues enable row level security;
create policy "public read venues" on public.venues for select using (true);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid references public.venues(id),
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  description text,
  category text,
  cover_image_url text,
  start_time timestamptz,
  end_time timestamptz,
  price_dzd numeric(10,2) default 0,
  is_free boolean default true,
  city text default 'Algiers',
  created_at timestamptz default now()
);
alter table public.events enable row level security;
create policy "public read events" on public.events for select using (true);

create table public.saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  venue_id uuid references public.venues(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  saved_at timestamptz
);
