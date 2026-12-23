import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = process.env.DISCOVERY_DATA ?? path.join(ROOT, 'data');

// Usage rights recorded with every source row. Google Maps content is used to FIND places
// and is never cleared for publication on its own (Google's terms restrict storing it as an
// independent database); a field is publishable only with a non-Google source behind it.
export const RIGHTS = {
  google_maps: 'discovery-only: locate and verify; not publishable on its own (Google Maps terms)',
  osm: 'ODbL 1.0: publishable with "© OpenStreetMap contributors" attribution; share-alike for derived databases',
  overture: 'Overture Maps places: CDLA-Permissive-2.0 (some sources ODbL); publishable with attribution',
  website: 'facts published by the business itself (contact, hours, prices, offers): publishable as facts with a link; photos and text not copied without permission',
  social: 'public social profile link only; content not copied',
  images: 'third-party images: downloaded only to analyse them (what the place shows, text in the image); never published or re-hosted without the owner\'s permission',
  geoboundaries: 'geoBoundaries ADM1 ODbL 1.0 / ADM3 CC BY-SA 2.0: boundaries for coverage only',
};

const SCHEMA = `
pragma journal_mode = wal;
pragma busy_timeout = 30000;
pragma foreign_keys = on;
create table if not exists regions (id text primary key, name text, geometry text not null, bbox text, created_at text default (datetime('now')));
create table if not exists communes (id integer primary key, region_id text not null, name text not null, geometry text not null, lat real, lng real, unique(region_id, name));
create table if not exists cells (
  id integer primary key, region_id text not null, lat real not null, lng real not null, radius_m real not null,
  level integer not null default 0, parent_id integer, commune text, created_at text default (datetime('now')));
create index if not exists cells_region on cells(region_id, level);
create table if not exists keywords (id integer primary key, category text not null, term text not null unique, lang text, priority integer not null);
create table if not exists jobs (
  id integer primary key, cell_id integer not null references cells(id), keyword_id integer not null references keywords(id),
  status text not null default 'pending' check (status in ('pending','running','done','failed','skipped')),
  priority integer not null, attempts integer not null default 0, results integer, new_places integer, capped integer default 0,
  error text, started_at text, finished_at text, duration_ms integer, unique(cell_id, keyword_id));
create index if not exists jobs_queue on jobs(status, priority, id);
create table if not exists places (
  place_id text primary key, cid text, data_id text, name text, category text, categories text, address text, complete_address text,
  lat real, lng real, plus_code text, phone text, phone_key text, website text, website_kind text, hours text,
  rating real, review_count integer, price_range text, description text, thumbnail text, status text, link text,
  region_id text, commune text, coord_flag text default 'unchecked', coord_note text,
  first_seen text default (datetime('now')), last_seen text default (datetime('now')), seen_count integer default 1,
  first_job integer, raw text);
create index if not exists places_geo on places(lat, lng);
create table if not exists place_hits (place_id text not null, job_id integer not null, rank integer, primary key (place_id, job_id));
create table if not exists sources (
  id integer primary key, place_id text not null, source text not null, source_ref text, retrieved_at text not null,
  rights text not null, confidence real, fields text, unique(place_id, source, source_ref));
create table if not exists catalog (
  venue_id text primary key, google_place_id text, name text, category text, lat real, lng real, phone_key text,
  address text, source text, has_cover integer, synced_at text);
create index if not exists catalog_gpid on catalog(google_place_id);
create table if not exists matches (
  place_id text primary key, venue_id text, method text, score real, verdict text check (verdict in ('duplicate','possible','new')),
  distance_m real, decided_at text default (datetime('now')));
create table if not exists internal_dupes (a text, b text, score real, method text, primary key (a, b));
create table if not exists osm_places (osm_id text primary key, name text, names text, category text, lat real, lng real, tags text, region_id text, retrieved_at text);
create table if not exists overture_places (id text primary key, name text, category text, lat real, lng real, websites text, phones text, socials text, sources text, confidence real, region_id text, retrieved_at text);
create table if not exists links (place_id text not null, source text not null, ref text not null, score real, distance_m real, primary key (place_id, source, ref));
create table if not exists enrichment (
  id integer primary key, place_id text not null, url text not null, kind text, status text, http_status integer,
  fetched_at text, title text, description text, emails text, phones text, socials text, menu_links text, pdf_links text,
  price_mentions text, og_image text, jsonld text, pages integer, error text, unique(place_id, url));
create table if not exists agency_offers (
  id integer primary key, place_id text not null, url text not null, title text, destination text, price_text text,
  price_value real, currency text, dates_text text, snippet text, kind text, retrieved_at text, unique(place_id, url, title, price_text));
-- Catalogue intelligence (local only; nothing here is written to production).
-- pages: text of a fetched web page, so classification and offerings can be re-derived without refetching.
create table if not exists pages (
  url text primary key, place_id text not null, fetched_at text not null, http_status integer, title text, text text, links text, images text);
create index if not exists pages_place on pages(place_id);
-- images: every image candidate found for a place, its provenance and what analysis found in it.
create table if not exists images (
  id integer primary key, place_id text not null, url text not null, source text not null, page_url text, alt text,
  status text default 'found', file text, sha1 text, width integer, height integer, bytes integer, fetched_at text,
  kind text, kind_score real, labels text, ocr_text text, ocr_lang text, analysed_at text, error text, unique(place_id, url));
create index if not exists images_status on images(status);
-- offerings: what people can do / get at a place. One establishment, many offerings.
-- type: activity | experience | service | facility | food | stay | package | event
-- status: stated (the business says so) | observed (seen in a photo) | listed (a directory says so) | advertised (promotion, may be stale)
create table if not exists offerings (
  id integer primary key, place_id text not null, type text not null, key text not null, label text,
  status text not null, source text not null, evidence text, confidence real, first_seen text default (datetime('now')),
  unique(place_id, key, source));
-- verification: one row per place (or catalogue venue, as 'venue:<id>'): current verdict and why.
create table if not exists verification (
  subject text primary key, status text not null, place_type text, purday_kind text, confidence real,
  sources text, conflicts text, notes text, verified_at text default (datetime('now')));
-- proposals: audit trail of proposed corrections. Never applied to production by this tool.
create table if not exists proposals (
  id integer primary key, subject text not null, field text not null, current_value text, proposed_value text,
  reason text not null, evidence text, confidence real, status text default 'proposed', created_at text default (datetime('now')),
  unique(subject, field, proposed_value));
create table if not exists documents (
  id integer primary key, place_id text not null, url text not null, kind text, status text, file text, pages integer,
  text text, ocr integer default 0, fetched_at text, error text, unique(place_id, url));
-- extracted: facts read from an image (OCR), a PDF or a page: menu items, prices, packages, dates, contacts.
create table if not exists extracted (
  id integer primary key, place_id text not null, source_kind text not null, source_ref text not null, kind text not null,
  value text not null, price_value real, currency text, context text, confidence real, created_at text default (datetime('now')),
  unique(place_id, source_ref, kind, value));
create table if not exists runs (id integer primary key, command text, started_at text default (datetime('now')), finished_at text, stats text);
`;

export function openDb(file = path.join(DATA, 'discovery.sqlite')) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  // additive column upgrades for databases created by an earlier version
  for (const [t, c, type] of [['agency_offers', 'kind', 'text'], ['enrichment', 'attempts', 'integer default 1'], ['catalog', 'cover_url', 'text'], ['agency_offers', 'source', 'text']]) {
    if (!db.prepare(`select 1 from pragma_table_info('${t}') where name = ?`).get(c)) db.exec(`alter table ${t} add column ${c} ${type}`);
  }
  return db;
}

// begin immediate: take the write lock up front, so a second process waits (busy_timeout)
// instead of failing on a read-to-write upgrade.
export function tx(db, fn) {
  db.exec('begin immediate');
  try { const r = fn(); db.exec('commit'); return r; } catch (e) { db.exec('rollback'); throw e; }
}
