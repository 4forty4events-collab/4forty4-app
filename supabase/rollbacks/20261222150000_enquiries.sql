-- Rollback for 20261222150000_enquiries. Deletes enquiry history kept in accounts (the app
-- falls back to keeping new ones on the device).
drop function if exists public.enquiry_count(uuid);
drop table if exists public.enquiries;
drop function if exists public.guard_enquiry_update();
