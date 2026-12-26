-- When a call was really connected, and how long each step of connecting takes.
-- Doesn't touch call_settings: what is switched on, and every limit, stays as it is.
begin;

-- Set once, by the first person in the call who hears someone else. Answered is not the same as
-- connected: people can pick up and still never hear each other.
alter table public.calls add column if not exists connected_at timestamptz;
create or replace function public.call_connected(p_call uuid) returns void
language sql security definer set search_path = public as $$
  update public.calls c set connected_at = now() where c.id = p_call and c.connected_at is null and c.status = 'active'
     and exists (select 1 from public.call_participants p where p.call_id = c.id and p.user_id = auth.uid() and p.state = 'joined')
     and (select count(*) from public.call_participants p where p.call_id = c.id and p.state = 'joined') >= 2;
$$;

-- Anonymous: no person, no call, no conversation, no address, and the time only to the hour.
-- Kept 90 days. Clients can add a row and can't read any.
create table if not exists public.call_timings (
  id bigint generated always as identity primary key,
  hour timestamptz not null default date_trunc('hour', now()),
  role text not null check (role in ('start', 'answer')),
  outcome text not null check (outcome in ('connected', 'failed', 'left')),
  stage text not null check (stage in ('library', 'microphone', 'token', 'livekit', 'audio', 'done')),
  group_call boolean not null, video boolean not null,
  device text not null check (device in ('iphone', 'android', 'computer')),
  retries smallint not null,
  library_ms integer, mic_ms integer, token_ms integer, livekit_ms integer, audio_ms integer, total_ms integer
);
create index if not exists call_timings_hour on public.call_timings (hour);
alter table public.call_timings enable row level security;
revoke all on public.call_timings from public, anon, authenticated;

create or replace function public.log_call_timing(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from public.call_token_requests where user_id = auth.uid() and at > now() - interval '1 hour') then return; end if; -- only someone who has just used calls
  delete from public.call_timings where hour < now() - interval '90 days';
  if (select count(*) from public.call_timings where hour = date_trunc('hour', now())) >= 500 then return; end if;
  insert into public.call_timings (role, outcome, stage, group_call, video, device, retries, library_ms, mic_ms, token_ms, livekit_ms, audio_ms, total_ms)
  values (p->>'role', p->>'outcome', p->>'stage', coalesce((p->>'group')::boolean, false), coalesce((p->>'video')::boolean, false), p->>'device', least(9, greatest(0, coalesce((p->>'retries')::int, 0))),
          least(120000, greatest(0, (p->>'library')::int)), least(120000, greatest(0, (p->>'mic')::int)), least(120000, greatest(0, (p->>'token')::int)), least(120000, greatest(0, (p->>'livekit')::int)), least(120000, greatest(0, (p->>'audio')::int)), least(300000, greatest(0, (p->>'total')::int)));
exception when others then null; -- a measurement must never get in the way of a call
end $$;

revoke execute on function public.call_connected(uuid), public.log_call_timing(jsonb) from public, anon;
grant execute on function public.call_connected(uuid), public.log_call_timing(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
