-- Alerts when Purday is closed, on the website: one row per browser that asked for them. The keys only let us seal a message
-- for that browser. Nobody reads this table through the API, not even its owner: the browser itself knows whether it is on.
begin;
create table public.web_push_subscriptions (
  endpoint text primary key check (length(endpoint) between 20 and 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'), auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  lang text not null default 'en' check (lang in ('en', 'fr', 'ar')), updated_at timestamptz not null default now()
);
create index web_push_subscriptions_user on public.web_push_subscriptions (user_id, updated_at desc);
alter table public.web_push_subscriptions enable row level security;
revoke all on public.web_push_subscriptions from public, anon, authenticated; grant all on public.web_push_subscriptions to service_role;

create function public.register_web_push(p_endpoint text, p_p256dh text, p_auth text, p_lang text default 'en') returns void language plpgsql security definer set search_path to 'public' as $f$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  -- One browser, one account: whoever is signed in there now.
  insert into public.web_push_subscriptions (endpoint, user_id, p256dh, auth, lang) values (p_endpoint, auth.uid(), p_p256dh, p_auth, case when p_lang in ('en', 'fr', 'ar') then p_lang else 'en' end)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, updated_at = now();
  delete from public.web_push_subscriptions where endpoint in (select endpoint from public.web_push_subscriptions where user_id = auth.uid() order by updated_at desc, endpoint = p_endpoint desc offset 8);
end $f$;
create function public.unregister_web_push(p_endpoint text) returns void language sql security definer set search_path to 'public' as $f$
  delete from public.web_push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$f$;
revoke all on function public.register_web_push(text, text, text, text), public.unregister_web_push(text) from public, anon;
grant execute on function public.register_web_push(text, text, text, text), public.unregister_web_push(text) to authenticated;
commit;
