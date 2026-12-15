-- Push activation: the parked 20260709160000_push_delivery objects, made safe to turn on,
-- plus token registration that survives an account switch on the same device.
-- Idempotent and additive: no drops of data, no destructive changes.

-- 1. Device tokens (same shape as 20260709160000_push_delivery).
create table if not exists public.push_tokens (
  user_id    uuid not null references auth.users(id) on delete cascade,
  token      text primary key,
  platform   text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
drop policy if exists "own push tokens" on public.push_tokens;
create policy "own push tokens" on public.push_tokens
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 2. Delivery marker.
alter table public.notifications add column if not exists pushed_at timestamptz;
create index if not exists notifications_undelivered_idx
  on public.notifications (created_at) where pushed_at is null;

-- 3. Everything that already exists is history, not news: mark it delivered so turning
--    push on never sends a backlog. (Only rows created before this migration ran.)
update public.notifications set pushed_at = created_at
where pushed_at is null and created_at < now();

-- 4. Register / unregister. A token belongs to whichever account is signed in on that
--    device now — a plain upsert can't move a row owned by the previous account (RLS),
--    so registration goes through a definer function that reassigns it to the caller.
create or replace function public.register_push_token(p_token text, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_token is null or length(p_token) < 10 or length(p_token) > 300 then
    raise exception 'BAD_TOKEN';
  end if;
  insert into public.push_tokens (user_id, token, platform, updated_at)
  values (auth.uid(), p_token, left(p_platform, 16), now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;
