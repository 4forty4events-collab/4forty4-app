-- Destination discovery import (tools/discovery). Additive only: no existing row or column changes.
--   1. venues.source may be 'discovery' (places found by the discovery engine and published from
--      open data: Overture Maps, OpenStreetMap, the business's own website).
--   2. venues.website: the business's own site, when an open source or the site itself confirms it.
--   3. venue_attributions: where each published field came from and under which licence, so
--      attribution and provenance survive in production. Readable by everyone (it is shown as
--      credits), writable only by the service role.

alter table public.venues drop constraint if exists venues_source_check;
alter table public.venues add constraint venues_source_check
  check (source = any (array['manual'::text, 'google'::text, 'google_maps_scrape'::text, 'discovery'::text]));

alter table public.venues add column if not exists website text;

create table if not exists public.venue_attributions (
  venue_id     uuid        not null references public.venues(id) on delete cascade,
  field        text        not null,          -- name, position, category, phone, website, record
  source       text        not null,          -- overture, osm, website, geoboundaries, purday_discovery
  source_ref   text,                          -- record id at the source, or the import batch for 'record'
  licence      text,                          -- e.g. CDLA-Permissive-2.0, ODbL-1.0
  retrieved_at timestamptz,
  created_at   timestamptz not null default now(),
  primary key (venue_id, field)
);

alter table public.venue_attributions enable row level security;
drop policy if exists "venue attributions are public" on public.venue_attributions;
create policy "venue attributions are public" on public.venue_attributions for select using (true);

create index if not exists idx_venues_source on public.venues (source);
