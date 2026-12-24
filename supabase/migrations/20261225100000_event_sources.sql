-- Where an event listing came from, so an ingested event can always be traced to the page
-- that announced it (Design Bible: nothing displayed may be fabricated). Additive only.
-- Rollback: alter table public.events drop column if exists source_url, drop column if exists source_name;
alter table public.events add column if not exists source_url text;
alter table public.events add column if not exists source_name text;
create unique index if not exists events_source_url_start_uniq on public.events (source_url, start_time) where source_url is not null;
