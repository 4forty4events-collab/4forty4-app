-- NOT APPLIED to production. Requires 20261226120000_calls.sql.
--
-- Which calls the switch opens. As shipped: outing calls, sound only. So
--   update call_settings set enabled = true;
-- opens nothing else. Everything:
--   update call_settings set allowed_kinds = '{direct,group,outing}', video_allowed = true;
-- The database enforces this on every start and join; the app only hides what is off.
-- Rollback: supabase/rollbacks/20261226140000_call_scope.rollback.sql
begin;

alter table public.call_settings add column allowed_kinds text[] not null default '{outing}'
  check (allowed_kinds <@ '{direct,group,outing}'::text[] and array_position(allowed_kinds, null) is null);
alter table public.call_settings add column video_allowed boolean not null default false;

create function public.call_options() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled', enabled, 'kinds', allowed_kinds, 'video', video_allowed) from public.call_settings;
$$;

-- Every new call and every join passes here, whichever function made it.
create function public.check_call_scope() returns trigger
language plpgsql security definer set search_path = public as $$
declare s public.call_settings; v_kind text; v_video boolean;
begin
  select * into s from public.call_settings;
  if tg_table_name = 'calls' then v_kind := new.kind; v_video := new.video;
  else select kind, video into v_kind, v_video from public.calls where id = new.call_id; end if;
  if not (v_kind = any (s.allowed_kinds)) or (v_video and not s.video_allowed) then raise exception 'CALLS_OFF' using errcode = '55000'; end if;
  return new;
end $$;
create trigger trg_call_scope before insert on public.calls for each row execute function public.check_call_scope();
create trigger trg_call_scope before insert or update of state on public.call_participants for each row when (new.state = 'joined') execute function public.check_call_scope();

-- Narrowing it ends the calls no longer allowed, at once.
create function public.apply_call_scope() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select id from public.calls where status <> 'ended' and (not (kind = any (new.allowed_kinds)) or (video and not new.video_allowed)) loop
    perform public.finish_call(r.id, 'switched_off'); end loop;
  return null;
end $$;
create trigger trg_apply_call_scope after update on public.call_settings for each row execute function public.apply_call_scope();

create or replace function public.call_access(p_call uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (select enabled from public.call_settings) and public.call_eligible(p_call, auth.uid())
    and exists (select 1 from public.call_participants p join public.calls c on c.id = p.call_id, public.call_settings s
                 where p.call_id = p_call and p.user_id = auth.uid() and p.state = 'joined' and c.status <> 'ended'
                   and c.kind = any (s.allowed_kinds) and (s.video_allowed or not c.video));
$$;

revoke all on function public.check_call_scope(), public.apply_call_scope(), public.call_options() from public, anon, authenticated;
grant execute on function public.call_options() to authenticated;
commit;
