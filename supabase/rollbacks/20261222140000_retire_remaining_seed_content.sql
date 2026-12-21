-- Rollback for 20261222140000_retire_remaining_seed_content: puts every retired row back
-- from retired_demo_rows (parents first) and restores the 6 featured flags, then removes
-- those archive entries. Safe to run only after the migration; a no-op otherwise.
do $$
begin
  insert into public.notifications select (jsonb_populate_record(null::public.notifications, row_data)).* from public.retired_demo_rows where table_name = 'notifications' on conflict do nothing;
  insert into public.collections select (jsonb_populate_record(null::public.collections, row_data)).* from public.retired_demo_rows where table_name = 'collections' on conflict do nothing;
  insert into public.collection_items select (jsonb_populate_record(null::public.collection_items, row_data)).* from public.retired_demo_rows where table_name = 'collection_items' on conflict do nothing;
  insert into public.budget_plans select (jsonb_populate_record(null::public.budget_plans, row_data)).* from public.retired_demo_rows where table_name = 'budget_plans' on conflict do nothing;
  insert into public.budget_items select (jsonb_populate_record(null::public.budget_items, row_data)).* from public.retired_demo_rows where table_name = 'budget_items' on conflict do nothing;
  insert into public.saved_items select (jsonb_populate_record(null::public.saved_items, row_data)).* from public.retired_demo_rows where table_name = 'saved_items' on conflict do nothing;
  update public.venues v set is_featured = true from public.retired_demo_rows r where r.table_name = 'venues.is_featured' and r.row_id = v.id;
  delete from public.retired_demo_rows where table_name in ('notifications', 'collections', 'collection_items', 'budget_plans', 'budget_items', 'saved_items', 'venues.is_featured');
end $$;
