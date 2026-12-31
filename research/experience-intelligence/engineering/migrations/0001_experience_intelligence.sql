-- PROPOSED — review before applying; nothing here has been run.
--
-- 0001_experience_intelligence.sql
-- Purday experience-intelligence layer: occasion templates, planning rules, curated combinations,
-- curated collections, research provenance records and EN/FR/AR venue content.
--
-- Written 2026-12-31 against a read-only description of public.venues (information_schema snapshot).
-- It has not been executed against any database, local or remote. Before applying:
--   1. run it on a Supabase branch / local stack first;
--   2. check that public.venues(id) is uuid and the primary key (assumed below);
--   3. confirm the RLS posture (public SELECT for anon + authenticated, no write policies; the
--      service role bypasses RLS and is the only writer).
-- Data is loaded separately by engineering/ingest/seed_experience.sql (tools/build_seed_sql.py),
-- which is idempotent (INSERT ... ON CONFLICT DO UPDATE).
--
-- Design notes
--   * Research ids (text, 'dz-…' places, 'combo-…' combinations, 'ev-…' events) stay the stable keys for
--     everything in this layer. venue_id columns are nullable FKs to public.venues so a stop or a text
--     can exist before (or without) its venue row; the planner resolves research_id -> venue_id.
--   * New venue rows created from research use id = uuid5(uuid5(NAMESPACE_URL,'purday-research'), research_id).
--   * Nothing in this file alters public.venues, public.venue_attributions or public.events.

begin;

-- ---------------------------------------------------------------------------------------------
-- experience_templates
-- ---------------------------------------------------------------------------------------------
create table if not exists public.experience_templates (
  id              text primary key,
  template_group  text not null,
  title_en        text,
  payload         jsonb not null,
  version         text not null,
  updated_at      timestamptz not null default now(),
  constraint experience_templates_group_chk
    check (template_group in ('romantic','celebration','friends','family','solo','tourism','lifestyle'))
);
comment on table  public.experience_templates is
  'Occasion templates (templates/occasions.json). payload holds the full template: required_elements, preferred/excluded categories, max_stops, ideal_duration_minutes, budget, time_of_day, weather, alternatives, quality_criteria, audience. Evaluation semantics: engineering/integration-spec.md.';
comment on column public.experience_templates.id is 'Template id, e.g. romantic-first-date.';
comment on column public.experience_templates.template_group is 'Template group ("group" in the source file; renamed because GROUP is a reserved word).';
comment on column public.experience_templates.payload is 'Full template object as authored.';
comment on column public.experience_templates.version is 'Version string of templates/occasions.json the row came from.';

-- ---------------------------------------------------------------------------------------------
-- experience_rules (global rules + context exclusions)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.experience_rules (
  id          text primary key,
  source      text not null,
  kind        text not null,
  apply_order integer not null,
  payload     jsonb not null,
  version     text not null,
  updated_at  timestamptz not null default now(),
  constraint experience_rules_source_chk check (source in ('experience-rules','exclusions')),
  constraint experience_rules_kind_chk   check (kind in ('hard','soft','exclusion','notice'))
);
comment on table  public.experience_rules is
  'Global planning rules (templates/experience-rules.json, ids R01…) and context exclusions (templates/exclusions.json, ids X01…). Applied in apply_order: exclusions first as candidate filters, then hard rules, then template criteria, then soft rules as score penalties (see integration-spec.md).';
comment on column public.experience_rules.kind is 'hard | soft (rules), exclusion | notice (exclusions; notice = attach_notice, never filters).';
comment on column public.experience_rules.apply_order is 'Evaluation order within the planner; lower first.';

-- ---------------------------------------------------------------------------------------------
-- research_records (provenance-bearing research payloads)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.research_records (
  research_id    text primary key,
  venue_id       uuid references public.venues(id) on delete set null,
  record_type    text not null,
  city_slug      text not null,
  payload        jsonb not null,
  confidence     text not null,
  last_verified  date not null,
  updated_at     timestamptz not null default now(),
  constraint research_records_confidence_chk check (confidence in ('high','medium','low'))
);
create index if not exists research_records_venue_id_idx on public.research_records (venue_id);
create index if not exists research_records_city_idx     on public.research_records (city_slug);
comment on table  public.research_records is
  'One row per research place record (places/algeria/*.json, schema schemas/place.schema.json). payload keeps every field incl. evidence, sources, aesthetic scores and research-only moment flags (dj, dancing, sunset, pool) that public.venues.moments does not carry. The planner reads quality fields from here.';
comment on column public.research_records.venue_id is 'Resolved venues.id: existing_venue_id, or the uuid5 row created by ingestion; null while the record sits in the review queue.';
comment on column public.research_records.confidence is 'verification.confidence of the record (high | medium | low).';
comment on column public.research_records.last_verified is 'verification.last_verified; drives re-verification cadence.';

-- ---------------------------------------------------------------------------------------------
-- experience_combinations + combination_stops
-- ---------------------------------------------------------------------------------------------
create table if not exists public.experience_combinations (
  id            text primary key,
  city          text not null,
  city_display  text,
  title         text not null,
  template_ids  text[] not null,
  themes        text[] not null default '{}',
  payload       jsonb not null,
  confidence    text not null,
  version       text not null,
  updated_at    timestamptz not null default now(),
  constraint experience_combinations_confidence_chk check (confidence in ('high','medium','low'))
);
create index if not exists experience_combinations_city_idx      on public.experience_combinations (city);
create index if not exists experience_combinations_templates_gin on public.experience_combinations using gin (template_ids);
comment on table  public.experience_combinations is
  'Hand-curated multi-stop outings (combinations/cities/*.json, schema schemas/combination.schema.json). payload holds the full record (titles fr/ar, why_it_works, budget, transport, hours_compatibility, needs_verification…).';
comment on column public.experience_combinations.city is 'Research city slug (algiers, oran, …).';
comment on column public.experience_combinations.city_display is 'Production display name for the city (Algiers, Béjaïa, …).';
comment on column public.experience_combinations.themes is 'Theme lists the combination appears in (combinations/{theme}.json: romantic, birthdays, friends, family, tourism, solo, lifestyle, evening).';

create table if not exists public.combination_stops (
  combination_id  text not null references public.experience_combinations(id) on delete cascade,
  ord             integer not null,
  research_id     text not null references public.research_records(research_id),
  venue_id        uuid references public.venues(id) on delete set null,
  role            text not null,
  dwell_minutes   integer not null,
  travel          jsonb,
  alternatives    text[] not null default '{}',
  primary key (combination_id, ord),
  constraint combination_stops_ord_chk   check (ord >= 1),
  constraint combination_stops_dwell_chk check (dwell_minutes >= 10),
  constraint combination_stops_role_chk  check (role in ('opener','main','meal','dessert','sunset','nightcap','nightlife','activity','walk','culture','rest'))
);
create index if not exists combination_stops_venue_id_idx    on public.combination_stops (venue_id);
create index if not exists combination_stops_research_id_idx on public.combination_stops (research_id);
comment on table  public.combination_stops is 'Ordered stops of a combination.';
comment on column public.combination_stops.research_id is 'Place research id (dz-…); always set.';
comment on column public.combination_stops.venue_id is 'venues.id the stop resolves to (rule R19); null if the place is not (yet) a venue row — the app must hide or flag such combinations.';
comment on column public.combination_stops.travel is 'travel_to_next: {mode, minutes, km, basis}; null on the last stop. basis computed_haversine = straight-line between possibly approximate pins.';
comment on column public.combination_stops.alternatives is 'Research ids that can substitute this stop.';

-- ---------------------------------------------------------------------------------------------
-- curated_collections + curated_collection_items
-- ---------------------------------------------------------------------------------------------
create table if not exists public.curated_collections (
  id                 text primary key,
  title              text not null,
  scope              text not null,
  criteria           text,
  evidence_strength  text,
  i18n               jsonb,
  payload            jsonb not null,
  version            text not null,
  updated_at         timestamptz not null default now()
);
comment on table  public.curated_collections is
  'Ranked lists from rankings/top-picks.json (best-nightlife-algiers, best-sunset, top-picks-oran, …). scope = city slug, national or per_city_dynamic. Ranking method: rankings/ranking-methodology.md.';
comment on column public.curated_collections.i18n is 'Display copy per language from content/collection-descriptions.json: {"en":{"title","intro"},"fr":{…},"ar":{…}}; null when not written.';
comment on column public.curated_collections.payload is 'Collection header fields plus extras such as candidate_place_ids for per_city_dynamic collections.';

create table if not exists public.curated_collection_items (
  collection_id  text not null references public.curated_collections(id) on delete cascade,
  rank           integer not null,
  research_id    text references public.research_records(research_id),
  venue_id       uuid references public.venues(id) on delete set null,
  city           text,
  score          numeric,
  components     jsonb,
  reason         text,
  payload        jsonb not null,
  primary key (collection_id, rank),
  constraint curated_collection_items_target_chk check (research_id is not null or city is not null)
);
create index if not exists curated_collection_items_venue_id_idx on public.curated_collection_items (venue_id);
comment on table  public.curated_collection_items is 'Ranked members of a curated collection: a place (research_id/venue_id) or, for destination lists, a city slug.';
comment on column public.curated_collection_items.components is 'Score components: fit, aesthetic, aesthetic_basis, confidence, evidence_depth.';

-- ---------------------------------------------------------------------------------------------
-- venue_content_i18n
-- ---------------------------------------------------------------------------------------------
create table if not exists public.venue_content_i18n (
  research_id       text not null references public.research_records(research_id) on delete cascade,
  lang              text not null,
  venue_id          uuid references public.venues(id) on delete set null,
  description       text not null,
  short_reason      text,
  basis_source_ids  text[] not null default '{}',
  updated_at        timestamptz not null default now(),
  primary key (research_id, lang),
  constraint venue_content_i18n_lang_chk check (lang in ('en','fr','ar'))
);
create unique index if not exists venue_content_i18n_venue_lang_uq
  on public.venue_content_i18n (venue_id, lang) where venue_id is not null;
comment on table  public.venue_content_i18n is
  'EN/FR/AR descriptions and one-line reasons written from research facts (content/place-descriptions/*.json). Keyed by research_id; venue_id resolves to venues.id. Written only for medium/high-confidence records.';
comment on column public.venue_content_i18n.basis_source_ids is 'Source ids inside the research record the text is based on.';

-- ---------------------------------------------------------------------------------------------
-- Row level security: public read, no write policies (service role writes)
-- ---------------------------------------------------------------------------------------------
alter table public.experience_templates      enable row level security;
alter table public.experience_rules          enable row level security;
alter table public.research_records          enable row level security;
alter table public.experience_combinations   enable row level security;
alter table public.combination_stops         enable row level security;
alter table public.curated_collections       enable row level security;
alter table public.curated_collection_items  enable row level security;
alter table public.venue_content_i18n        enable row level security;

drop policy if exists experience_templates_public_read     on public.experience_templates;
drop policy if exists experience_rules_public_read         on public.experience_rules;
drop policy if exists research_records_public_read         on public.research_records;
drop policy if exists experience_combinations_public_read  on public.experience_combinations;
drop policy if exists combination_stops_public_read        on public.combination_stops;
drop policy if exists curated_collections_public_read      on public.curated_collections;
drop policy if exists curated_collection_items_public_read on public.curated_collection_items;
drop policy if exists venue_content_i18n_public_read       on public.venue_content_i18n;

create policy experience_templates_public_read     on public.experience_templates     for select to anon, authenticated using (true);
create policy experience_rules_public_read         on public.experience_rules         for select to anon, authenticated using (true);
create policy research_records_public_read         on public.research_records         for select to anon, authenticated using (true);
create policy experience_combinations_public_read  on public.experience_combinations  for select to anon, authenticated using (true);
create policy combination_stops_public_read        on public.combination_stops        for select to anon, authenticated using (true);
create policy curated_collections_public_read      on public.curated_collections      for select to anon, authenticated using (true);
create policy curated_collection_items_public_read on public.curated_collection_items for select to anon, authenticated using (true);
create policy venue_content_i18n_public_read       on public.venue_content_i18n       for select to anon, authenticated using (true);

-- Explicit table privileges: read-only for client roles (RLS has no write policies either).
revoke insert, update, delete, truncate on
  public.experience_templates, public.experience_rules, public.research_records,
  public.experience_combinations, public.combination_stops, public.curated_collections,
  public.curated_collection_items, public.venue_content_i18n
  from anon, authenticated;
grant select on
  public.experience_templates, public.experience_rules, public.research_records,
  public.experience_combinations, public.combination_stops, public.curated_collections,
  public.curated_collection_items, public.venue_content_i18n
  to anon, authenticated;

commit;
