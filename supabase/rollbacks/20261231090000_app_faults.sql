-- Removes fault reports and what they counted. The app goes on without them.
begin; drop function public.report_fault(jsonb); drop table public.app_faults; commit;
