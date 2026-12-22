-- APPLIED to production 2026-12-22 (approved). Booking introductions ("Write an enquiry") kept with the account.
--
-- The app already records every enquiry before opening the business's WhatsApp / SMS /
-- Instagram / email / phone, on the device. With this table it keeps them in the account
-- instead (lib/enquiries.js switches automatically; nothing else changes).
--   * Only the person who made an enquiry can read or change it.
--   * status is the person's own record of the business's reply. Purday never sets
--     'confirmed' itself; there is no server code that writes it.
--   * Businesses get nothing personal from here. enquiry_count(venue) gives a venue's
--     owner (organizer) the number of enquiries started from Purday, nothing else.
-- Data: one new table and one function. No existing row changes.

create table if not exists public.enquiries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  venue_id    uuid references public.venues(id) on delete set null,
  venue_name  text not null check (length(venue_name) between 1 and 200),
  kind        text not null check (kind in ('stay', 'table', 'trip', 'activity', 'general')),
  channel     text not null check (channel in ('whatsapp', 'sms', 'instagram', 'email', 'call')),
  message     text not null check (length(message) between 1 and 4000),
  details     jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and length(details::text) <= 4000),
  status      text not null default 'sent' check (status in ('sent', 'awaiting', 'confirmed', 'declined', 'cancelled')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists enquiries_user_created on public.enquiries (user_id, created_at desc);
create index if not exists enquiries_venue on public.enquiries (venue_id);

alter table public.enquiries enable row level security;
revoke all on public.enquiries from anon;
grant select, insert, update, delete on public.enquiries to authenticated;
drop policy if exists "enquiries own" on public.enquiries;
create policy "enquiries own" on public.enquiries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- An enquiry's place, words and channel are what was sent: only its status can change.
create or replace function public.guard_enquiry_update() returns trigger
language plpgsql set search_path = public as $$
begin
  -- venue_id may only become null (the venue was removed; the history stays).
  if new.user_id is distinct from old.user_id or (new.venue_id is distinct from old.venue_id and new.venue_id is not null)
     or new.message is distinct from old.message or new.channel is distinct from old.channel
     or new.kind is distinct from old.kind or new.created_at is distinct from old.created_at then
    raise exception 'Only the status of an enquiry can change.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists enquiries_guard_update on public.enquiries;
create trigger enquiries_guard_update before update on public.enquiries
  for each row execute function public.guard_enquiry_update();

-- For a venue's owner: how many enquiries Purday sent their way. A number, no people.
create or replace function public.enquiry_count(p_venue uuid) returns integer
language sql stable security definer set search_path = public as $$
  select case when exists (
           select 1 from public.venues v join public.organizers o on o.id = v.organizer_id
            where v.id = p_venue and o.owner_id = auth.uid())
         then (select count(*)::int from public.enquiries where venue_id = p_venue)
         else null end
$$;
revoke all on function public.enquiry_count(uuid) from public, anon;
grant execute on function public.enquiry_count(uuid) to authenticated;
