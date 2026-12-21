-- ROLLBACK for 20261222120000: puts the 20 archived rows back exactly as they were.
do $$
begin
  if (select count(*) from public.retired_demo_rows) <> 20 then
    raise exception 'Expected 20 archived rows.';
  end if;
  insert into public.events        select (jsonb_populate_record(null::public.events, row_data)).*        from public.retired_demo_rows where table_name = 'events';
  insert into public.premium_drops select (jsonb_populate_record(null::public.premium_drops, row_data)).* from public.retired_demo_rows where table_name = 'premium_drops';
  insert into public.drop_claims   select (jsonb_populate_record(null::public.drop_claims, row_data)).*   from public.retired_demo_rows where table_name = 'drop_claims';
  -- Otherwise each review would write a second, new activity row and lose its original
  -- timestamps. Ratings still recalculate (trg_community_rating stays on).
  alter table public.reviews disable trigger trg_activity_on_review;
  alter table public.reviews disable trigger trg_review_verified;
  insert into public.reviews       select (jsonb_populate_record(null::public.reviews, row_data)).*       from public.retired_demo_rows where table_name = 'reviews';
  alter table public.reviews enable trigger trg_activity_on_review;
  alter table public.reviews enable trigger trg_review_verified;
  insert into public.activity      select (jsonb_populate_record(null::public.activity, row_data)).*      from public.retired_demo_rows where table_name = 'activity';
  drop table public.retired_demo_rows;
end $$;
