-- NOT APPLIED. Prepared for review (25 Dec 2026). Additive only.
--
-- What an event's own source says about it, and when we last checked:
--   status            scheduled | cancelled | postponed | sold_out — set only from the source
--                     page (schema.org eventStatus / offer availability, via
--                     tools/discovery/scripts/events-refresh.mjs) or by an admin/organizer;
--                     never inferred.
--   last_verified_at  the last time an ingester saw the event on its source page.
-- lib/events/status.js already reads `status`; until this lands every event is treated
-- as scheduled, and ingesters skip cancelled/postponed rows instead of listing them.
--
-- Rollback:
--   alter table public.events drop column if exists last_verified_at;
--   alter table public.events drop column if exists status;

alter table public.events
  add column if not exists status text not null default 'scheduled'
    check (status in ('scheduled', 'cancelled', 'postponed', 'sold_out'));

alter table public.events
  add column if not exists last_verified_at timestamptz;

-- Re-runs of an ingester touch only these two columns on rows they own (source_url set).
comment on column public.events.status is 'From the source page or an organizer; never inferred.';
comment on column public.events.last_verified_at is 'Last time an ingester saw this event on source_url.';
