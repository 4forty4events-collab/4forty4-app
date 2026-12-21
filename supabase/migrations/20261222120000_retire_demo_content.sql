-- FOR REVIEW. NOT APPLIED. Retires the demo rows seeded on 2026-07-14 by seed_demo.sql.
--
-- Deletes exactly 20 rows, by full id:
--   1 premium_drops, 1 drop_claims, 5 reviews, 5 activity, 8 events.
-- The 5 activity rows are the "reviewed a place" entries that trg_activity_on_review
-- wrote for those 5 reviews (they carry no review id, so no foreign key removes them).
--
-- Safeguards, all in one atomic block:
--   * Every row must still be the seeded row (exact seed timestamp / parent), or it aborts.
--   * Nothing is left to ON DELETE CASCADE. If ANY other row references these ids by
--     the time this runs (a save, stop, comment, claim, waitlist entry...), it aborts
--     and changes nothing, so the new reference can be looked at first.
--   * Each row is copied to retired_demo_rows (no client access) before deletion.
--   * Running it twice is a no-op.
--
-- Side effect, intended: trg_community_rating recalculates the 5 reviewed venues, which
-- return to "no community reviews". No venue row is deleted and Google ratings are untouched.

do $$
declare
  c_seeded constant timestamptz := '2026-07-14T22:37:41.345702+00:00';
  c_drop   constant uuid := '3783f7e5-8c28-4fea-9b25-6c7f98a2d14d';
  c_claim  constant uuid := '992cd6aa-3855-4f4a-adda-84465416a914';
  c_reviews constant uuid[] := array[
    '994dea6f-35ea-4086-919c-3989223a16e0', 'cfc7bc85-cc30-4e53-a530-6e487a67d926',
    '371f33f5-8ae1-4ba9-bbc9-03e4d0333297', 'ccc47326-9e87-4364-abd3-e7fc4d0838b7',
    '25b6f690-d2d9-441f-a84c-14b1183a044a']::uuid[];
  c_activity constant uuid[] := array[
    'f4b69dcb-7908-4843-8660-ea29eb5f4046', '775b7b0f-5a42-4e36-994e-d8967f0435d7',
    '242e49e7-2ccc-4ba8-a8cf-31805b77adc8', 'b865d339-91e3-45d8-b464-61e5494b7ff3',
    '13ec14e4-58ad-4e0b-be66-1a5cbb01368c']::uuid[];
  c_events constant uuid[] := array[
    'e70e5336-9605-4ca5-8746-7660d47183cb', '01087ba4-11f5-4638-84be-1a554aca2d2c',
    'd25d9efe-a1b6-4611-b95b-c41a9f522c46', 'a1827510-b497-4c3c-b89f-45968c446a83',
    '7c43b07e-6eb2-42c6-98a4-6ba1ecfa066e', '85a8db4a-3757-4b21-afc3-68bd02be8fcc',
    'ee4de752-9b76-4e15-8657-a9243f2b9ee9', '40d2807d-b5e9-407b-ba5e-453819171b93']::uuid[];
  v_fk record;
  v_n  integer;
begin
  -- Already done: nothing to do.
  if not exists (select 1 from public.premium_drops where id = c_drop)
     and not exists (select 1 from public.reviews where id = any (c_reviews))
     and not exists (select 1 from public.events where id = any (c_events)) then
    raise notice 'Demo content already retired.';
    return;
  end if;

  -- Hold the parents so no new reference can appear between the checks and the deletes.
  perform 1 from public.premium_drops where id = c_drop for update;
  perform 1 from public.reviews where id = any (c_reviews) for update;
  perform 1 from public.events where id = any (c_events) for update;

  -- 1. These must still be the seeded rows, all of them.
  select count(*) into v_n from public.premium_drops where id = c_drop and created_at = c_seeded;
  if v_n <> 1 then raise exception 'Expected 1 seeded drop, found %.', v_n; end if;
  select count(*) into v_n from public.drop_claims where id = c_claim and drop_id = c_drop;
  if v_n <> 1 then raise exception 'Expected 1 known claim, found %.', v_n; end if;
  select count(*) into v_n from public.reviews where id = any (c_reviews) and created_at = c_seeded and updated_at = c_seeded;
  if v_n <> 5 then raise exception 'Expected 5 unedited seeded reviews, found %.', v_n; end if;
  select count(*) into v_n from public.activity where id = any (c_activity) and created_at = c_seeded and verb = 'reviewed';
  if v_n <> 5 then raise exception 'Expected 5 seeded activity rows, found %.', v_n; end if;
  select count(*) into v_n from public.events where id = any (c_events) and created_at = c_seeded;
  if v_n <> 8 then raise exception 'Expected 8 seeded events, found %.', v_n; end if;

  -- 2. No other row may reference them. Reads the live foreign keys, so tables added
  --    after this was written are covered too.
  for v_fk in
    select c.conrelid::regclass as tbl, a.attname as col, c.confrelid as parent
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f'
       and c.confrelid in ('public.premium_drops'::regclass, 'public.reviews'::regclass, 'public.events'::regclass)
  loop
    execute format('select count(*) from %s where %I = any ($1) and to_jsonb(%s.*)->>''id'' is distinct from $2',
                   v_fk.tbl, v_fk.col, v_fk.tbl)
      into v_n
      using case v_fk.parent
              when 'public.premium_drops'::regclass then array[c_drop]
              when 'public.reviews'::regclass then c_reviews
              else c_events end,
            c_claim::text;
    if v_n > 0 then
      raise exception 'Stopped: % row(s) in %.% now reference this content. Review them first.', v_n, v_fk.tbl, v_fk.col;
    end if;
  end loop;

  -- 3. Archive, readable only by the database owner.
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
    select 'premium_drops', t.id, to_jsonb(t) from public.premium_drops t where t.id = c_drop
    union all select 'drop_claims', t.id, to_jsonb(t) from public.drop_claims t where t.id = c_claim
    union all select 'reviews', t.id, to_jsonb(t) from public.reviews t where t.id = any (c_reviews)
    union all select 'activity', t.id, to_jsonb(t) from public.activity t where t.id = any (c_activity)
    union all select 'events', t.id, to_jsonb(t) from public.events t where t.id = any (c_events);
  get diagnostics v_n = row_count;
  if v_n <> 20 then raise exception 'Archived % rows, expected 20.', v_n; end if;

  -- 4. Delete, children first.
  delete from public.drop_claims   where id = c_claim;
  delete from public.premium_drops where id = c_drop;
  delete from public.activity      where id = any (c_activity);
  delete from public.reviews       where id = any (c_reviews);
  delete from public.events        where id = any (c_events);
end $$;
