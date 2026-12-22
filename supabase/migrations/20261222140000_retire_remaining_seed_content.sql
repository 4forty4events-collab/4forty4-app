-- APPLIED to production 2026-12-22 (approved). Retires the rest of the rows seed_demo.sql wrote on 2026-07-14
-- (the first part, migration 20261222120000, retired its drop, reviews and events).
--
-- Scope, by full id only (25 changes):
--   4 notifications  the seeded bell items, incl. the fabricated "TravelWithZ started
--                    following you" (no such account or follow ever existed)
--   1 collection     "Date night in Algiers"  + its 4 collection_items
--   1 budget plan    "Weekend in Algiers"     + its 3 budget_items
--   4 saved_items    the four "favorite" saves the seed added to the owner's account
--   6 featured flags venues.is_featured set back to false on the 6 venues the seed
--                    picked (its rule: DZ, has cover, top 6 by rating then review count;
--                    the 7th venue in that order is not featured, so the 6 are exact).
--                    The venues themselves are untouched. The 8 other featured venues
--                    were featured later and are NOT in scope.
-- Explicitly out of scope: merch_products (kept), every other notification, save,
-- collection and budget plan, and every venue row.
--
-- Safeguards, all in one atomic block (same principles as 20261222120000):
--   * Each row must still be the seeded row (exact id + seed timestamp / title / parent),
--     or nothing changes.
--   * The collection must still hold exactly its 4 seeded items and the plan its 3;
--     anything added since means a real person used it, so it stops.
--   * No row anywhere may reference these rows (live foreign keys are read at run time,
--     including activity.collection_id); nothing is left to ON DELETE CASCADE.
--   * Every row (and each venue's previous flag) is copied to retired_demo_rows first.
--   * Running it twice is a no-op.

do $$
declare
  c_seeded constant timestamptz := '2026-07-14T22:37:41.345702+00:00';
  c_notifs constant uuid[] := array[
    'ef8a707d-cf1c-47df-93e6-32edfc37e58a',  -- Something's happening nearby
    '3344b34b-3a7b-4c3f-811c-d5222be6e5ba',  -- New follower (TravelWithZ)
    '67c3280e-7ed4-4e20-9ea6-6abdba1e08c0',  -- Tonight: Afrobeats Night
    'acbbd8dc-8a49-41ca-b8ca-85740cd88cd4']::uuid[]; -- 5 new spots for you
  c_coll constant uuid := 'f6a5632b-7af1-4ea5-81aa-e08182de4366';
  c_coll_items constant uuid[] := array[
    '1e988779-7d0e-4a35-a744-4b3e2eca22d6', '67130124-ac1f-4878-9300-05490d9bb035',
    '4bbee757-5174-4020-8bed-4d40b4b7b339', '33e55836-cf55-455b-9f96-1a74357337be']::uuid[];
  c_plan constant uuid := '7c50368e-13f8-4573-b692-296bb90d63e0';
  c_plan_items constant uuid[] := array[
    '7ce05fa9-6496-44bf-9dfa-3f8d9468530e', 'd633733e-e309-44ce-b5fc-c4bead6be735',
    '2d8f7bc8-0c48-4107-9f35-5bd7e7dbc04c']::uuid[];
  c_saves constant uuid[] := array[
    '99a514c3-a304-4340-8872-f0c9543f2f3f', '48cedeeb-cf41-4275-833d-ea8dd32c455a',
    'da9b1a03-6d70-4466-8b92-a0f1832165a1', 'b738fec5-836a-4e7b-9f9e-87eb69964e1b']::uuid[];
  c_featured constant uuid[] := array[
    '6d22615c-47d6-406b-a9dd-332046548b88',  -- L'escape room
    '04aae6ff-d58b-442e-87c5-94edddc07b1f',  -- Escape rooms - Break the Code
    '8d95992a-5a4c-4283-acc2-e5f1b7d5e6a8',  -- BENKO GAMES
    '2f80f319-68aa-4383-8a5c-8e511a17dd54',  -- Restaurant El Aqiq
    'd4282e75-7809-4395-b25a-a84177901af5',  -- Cafétéria Le Bayard
    '47826445-b135-46c1-aeec-37cb97766d0b']::uuid[]; -- L'escape room - The Zone
  v_fk record;
  v_n  integer;
begin
  if not exists (select 1 from public.notifications where id = any (c_notifs))
     and not exists (select 1 from public.collections where id = c_coll)
     and not exists (select 1 from public.budget_plans where id = c_plan)
     and not exists (select 1 from public.saved_items where id = any (c_saves))
     and not exists (select 1 from public.venues where id = any (c_featured) and is_featured) then
    raise notice 'Remaining seed content already retired.';
    return;
  end if;

  perform 1 from public.collections where id = c_coll for update;
  perform 1 from public.budget_plans where id = c_plan for update;

  -- 1. Still the seeded rows, all of them.
  select count(*) into v_n from public.notifications
   where id = any (c_notifs) and created_at between c_seeded - interval '3 hours' and c_seeded
     and title in ('Something''s happening nearby', 'New follower', 'Tonight: Afrobeats Night', '5 new spots for you');
  if v_n <> 4 then raise exception 'Expected 4 seeded notifications, found %.', v_n; end if;
  select count(*) into v_n from public.collections where id = c_coll and name = 'Date night in Algiers' and created_at = c_seeded;
  if v_n <> 1 then raise exception 'Expected the seeded collection, found %.', v_n; end if;
  select count(*) into v_n from public.collection_items where collection_id = c_coll;
  if v_n <> 4 then raise exception 'The collection now holds % items (seeded 4): someone used it. Review first.', v_n; end if;
  select count(*) into v_n from public.collection_items where id = any (c_coll_items) and collection_id = c_coll and added_at = c_seeded;
  if v_n <> 4 then raise exception 'Expected 4 seeded collection items, found %.', v_n; end if;
  select count(*) into v_n from public.budget_plans where id = c_plan and name = 'Weekend in Algiers' and created_at = c_seeded;
  if v_n <> 1 then raise exception 'Expected the seeded budget plan, found %.', v_n; end if;
  select count(*) into v_n from public.budget_items where plan_id = c_plan;
  if v_n <> 3 then raise exception 'The budget plan now holds % items (seeded 3): someone used it. Review first.', v_n; end if;
  select count(*) into v_n from public.budget_items where id = any (c_plan_items) and plan_id = c_plan and created_at = c_seeded and source = 'auto';
  if v_n <> 3 then raise exception 'Expected 3 seeded budget items, found %.', v_n; end if;
  select count(*) into v_n from public.saved_items where id = any (c_saves) and saved_at = c_seeded and list_type = 'favorite';
  if v_n <> 4 then raise exception 'Expected 4 seeded saves, found %.', v_n; end if;
  select count(*) into v_n from public.venues where id = any (c_featured);
  if v_n <> 6 then raise exception 'Expected 6 venues, found %.', v_n; end if;

  -- 2. Nothing else may reference these rows.
  for v_fk in
    select c.conrelid::regclass as tbl, a.attname as col, c.confrelid as parent
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid in ('public.notifications'::regclass, 'public.collections'::regclass,
                           'public.collection_items'::regclass, 'public.budget_plans'::regclass,
                           'public.budget_items'::regclass, 'public.saved_items'::regclass)
  loop
    execute format('select count(*) from %s where %I = any ($1) and not (to_jsonb(%s.*)->>''id'')::uuid = any ($2)',
                   v_fk.tbl, v_fk.col, v_fk.tbl)
      into v_n
      using case v_fk.parent
              when 'public.notifications'::regclass then c_notifs
              when 'public.collections'::regclass then array[c_coll]
              when 'public.collection_items'::regclass then c_coll_items
              when 'public.budget_plans'::regclass then array[c_plan]
              when 'public.budget_items'::regclass then c_plan_items
              else c_saves end,
            c_coll_items || c_plan_items;
    if v_n > 0 then
      raise exception 'Stopped: % row(s) in %.% reference this content. Review them first.', v_n, v_fk.tbl, v_fk.col;
    end if;
  end loop;

  -- 3. Archive (same table as the first part; readable only by the database owner).
  create table if not exists public.retired_demo_rows (
    table_name text not null,
    row_id     uuid not null,
    row_data   jsonb not null,
    retired_at timestamptz not null default now(),
    primary key (table_name, row_id)
  );
  alter table public.retired_demo_rows enable row level security;
  revoke all on public.retired_demo_rows from public, anon, authenticated;

  insert into public.retired_demo_rows (table_name, row_id, row_data)
    select 'notifications', t.id, to_jsonb(t) from public.notifications t where t.id = any (c_notifs)
    union all select 'collections', t.id, to_jsonb(t) from public.collections t where t.id = c_coll
    union all select 'collection_items', t.id, to_jsonb(t) from public.collection_items t where t.id = any (c_coll_items)
    union all select 'budget_plans', t.id, to_jsonb(t) from public.budget_plans t where t.id = c_plan
    union all select 'budget_items', t.id, to_jsonb(t) from public.budget_items t where t.id = any (c_plan_items)
    union all select 'saved_items', t.id, to_jsonb(t) from public.saved_items t where t.id = any (c_saves)
    union all select 'venues.is_featured', v.id,
                     jsonb_build_object('id', v.id, 'name', v.name, 'is_featured', v.is_featured,
                                        'change', 'is_featured set to false; venue row kept',
                                        'reason', 'flag set by seed_demo.sql on 2026-07-14')
                from public.venues v where v.id = any (c_featured) and v.is_featured;
  get diagnostics v_n = row_count;
  if v_n < 19 or v_n > 25 then raise exception 'Archived % rows, expected 19 to 25.', v_n; end if;

  -- 4. Children first, then parents; flags last. Only exact ids.
  delete from public.collection_items where id = any (c_coll_items);
  delete from public.collections      where id = c_coll;
  delete from public.budget_items     where id = any (c_plan_items);
  delete from public.budget_plans     where id = c_plan;
  delete from public.saved_items      where id = any (c_saves);
  delete from public.notifications    where id = any (c_notifs);
  update public.venues set is_featured = false where id = any (c_featured) and is_featured;
end $$;
