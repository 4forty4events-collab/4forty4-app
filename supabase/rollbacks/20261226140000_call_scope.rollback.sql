-- Rollback for 20261226140000_call_scope.sql. Run only with approval.
-- After this the one switch opens every kind of call again, so it is turned off here.
begin;
update public.call_settings set enabled = false;
drop trigger if exists trg_apply_call_scope on public.call_settings;
drop trigger if exists trg_call_scope on public.calls;
drop trigger if exists trg_call_scope on public.call_participants;
drop function if exists public.apply_call_scope(), public.check_call_scope(), public.call_options();
create or replace function public.call_access(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select enabled from public.call_settings) and public.call_eligible(p_call, auth.uid())
    and exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id where p.call_id = p_call and p.user_id = auth.uid() and p.state = 'joined' and c.status <> 'ended');
$$;
alter table public.call_settings drop column if exists allowed_kinds, drop column if exists video_allowed;
commit;
