-- Stage 6B — The visibility graph: who can see whom, and why.
--
-- Three things, one idea. People become findable only when there is a reason.
--
-- 1) profile_visibility BECOMES REAL.
--
--    `user_settings.profile_visibility` has existed since 2026-07-02, defaults to
--    'private', has a toggle in Settings labelled "Let others see your profile and
--    activity" — and was enforced NOWHERE. Every profile was fully public regardless of
--    what the switch said. A privacy control that does nothing is worse than a missing
--    one: it is a promise the product was not keeping.
--
--    What it now means, stated precisely so the UI copy can match it exactly:
--      private (default)  you are not discoverable — you do not appear in people search
--                         or in explorer suggestions, and your Passport is not readable
--                         by strangers.
--      public             you are discoverable by both.
--
--    What it deliberately does NOT mean: attribution. If you post publicly, your name and
--    avatar still appear on that post. Hiding those would leave unattributed content on
--    a shared feed, which is a different and worse problem. Discoverability and
--    attribution are separate questions and this setting only answers the first.
--
-- 2) PEOPLE SEARCH, filtered by that setting and by blocks.
--
-- 3) SUGGESTED EXPLORERS, and the rule that makes this Purday rather than a social
--    network: a person is surfaced ONLY with a REASON derived from something you have
--    both actually done — a shared outing, the same place, the same kind of place. There
--    is no "people you may know". If we cannot say why, we do not suggest them.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push`. Idempotent: safe to re-run.
--
-- ORDER: requires 20260829120000_safety_visibility (blocked_user_ids / hidden_user_ids).

-- ============================================================================
-- 1) CAN THIS PROFILE BE SEEN?
-- ============================================================================

-- Settings rows are created by handle_new_user(), but an account that predates that
-- trigger may have none. A missing row must read as the DEFAULT ('private'), not as
-- permission — coalescing the other way would silently expose every legacy account.
create or replace function public.is_profile_public(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.profile_visibility = 'public' from public.user_settings s where s.user_id = p_user),
    false
  );
$$;
-- authenticated only, NOT anon. Nothing in the client calls this directly — it exists for
-- can_view_profile() and the discovery RPCs, all of which are SECURITY DEFINER and so run
-- as the owner regardless. Granting it to anon would let an unauthenticated caller probe
-- any account's privacy setting one uuid at a time.
grant execute on function public.is_profile_public(uuid) to authenticated;

-- May the caller see p_user's profile in full?
--   · yourself, always
--   · a public profile
--   · never across a block, whichever direction it points
create or replace function public.can_view_profile(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_user is null then false
    when auth.uid() = p_user then true
    when public.is_blocked(auth.uid(), p_user) then false
    else public.is_profile_public(p_user)
  end;
$$;
-- Same reasoning: only explorer_passport_visible() calls it, and that is SECURITY DEFINER.
grant execute on function public.can_view_profile(uuid) to authenticated;

-- ============================================================================
-- 2) THE PASSPORT RESPECTS IT
--
--    explorer_passport() was granted to anon for ANY user id, so a stranger could read
--    anyone's cities, categories, streak and level by uuid alone. It now returns a
--    `private` marker instead, and the client renders a closed card rather than a grid of
--    blanks. Your own passport is always readable, so the Profile tab is unaffected.
-- ============================================================================
create or replace function public.explorer_passport_visible(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_profile(p_user) then
    return jsonb_build_object('private', true);
  end if;
  return public.explorer_passport(p_user);
end $$;
grant execute on function public.explorer_passport_visible(uuid) to anon, authenticated;

-- ============================================================================
-- 3) PEOPLE SEARCH
--
--    Only public profiles, never a blocked party, never yourself. Requires a real query:
--    an empty term returns nothing rather than enumerating the user base, which is the
--    difference between a search box and a directory.
-- ============================================================================
create or replace function public.search_people(p_query text, p_limit integer default 20)
returns table (id uuid, full_name text, avatar_url text, trust_tier text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.avatar_url, p.trust_tier
    from public.public_profiles p
   where length(btrim(coalesce(p_query, ''))) >= 2
     and p.full_name ilike '%' || btrim(p_query) || '%'
     and p.id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
     and public.is_profile_public(p.id)
     and not (p.id = any (public.blocked_user_ids()))
   order by
     -- Prefix matches first: typing "sar" should surface Sarah before Kassaro.
     case when p.full_name ilike btrim(p_query) || '%' then 0 else 1 end,
     p.full_name
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
grant execute on function public.search_people(text, integer) to authenticated;

-- ============================================================================
-- 4) SUGGESTED EXPLORERS — people you may want to explore WITH.
--
--    Every row carries the reason it exists, and the reason is a fact, not a euphemism
--    for an embedding. Three signals, strongest first:
--
--      1 shared outing     you were both on the same trip roster
--      2 shared place      you have both posted about or reviewed the same venue
--      3 shared taste      your most-posted category matches theirs
--
--    Excluded throughout: yourself, private profiles, anyone blocked or muted, and anyone
--    you already follow (suggesting someone you follow is noise).
--
--    `reason_label` is built here rather than in the client so the wording cannot drift
--    from the data that justifies it.
-- ============================================================================
create or replace function public.suggested_explorers(p_market text default null, p_limit integer default 12)
returns table (
  id uuid, full_name text, avatar_url text, trust_tier text,
  reason_kind text, reason_label text, reason_ref text
)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as uid),
  excluded as (
    select uid from (
      select unnest(public.hidden_user_ids()) as uid
      union all
      select f.following_id from public.follows f, me where f.follower_id = me.uid
      union all
      select uid from me
    ) x where uid is not null
  ),
  -- 1) A shared outing: the strongest signal there is, because it already happened.
  shared_outing as (
    select tp2.user_id as other, 1 as rank, 'outing'::text as kind,
           t.title as ref
      from public.trip_participants tp1
      join public.trip_participants tp2
        on tp2.trip_id = tp1.trip_id and tp2.user_id <> tp1.user_id
      join public.collaborative_trips t on t.id = tp1.trip_id
      cross join me
     where tp1.user_id = me.uid
  ),
  -- 2) The same place, from either posts or reviews.
  my_places as (
    select p.venue_id as vid from public.posts p, me
      where p.user_id = me.uid and p.venue_id is not null and p.status = 'published'
    union
    select r.venue_id from public.reviews r, me
      where r.user_id = me.uid and r.venue_id is not null and r.status = 'published'
  ),
  shared_place as (
    select o.user_id as other, 2 as rank, 'place'::text as kind, v.name as ref
      from (
        select p.user_id, p.venue_id from public.posts p
          where p.venue_id in (select vid from my_places) and p.status = 'published'
        union
        select r.user_id, r.venue_id from public.reviews r
          where r.venue_id in (select vid from my_places) and r.status = 'published'
      ) o
      join public.venues v on v.id = o.venue_id
     where (p_market is null or v.market = p_market or v.market is null)
  ),
  -- 3) Shared taste: the category each person posts about most.
  top_category as (
    select p.user_id, v.category, count(*) as n,
           row_number() over (partition by p.user_id order by count(*) desc) as rn
      from public.posts p
      join public.venues v on v.id = p.venue_id
     where p.status = 'published' and v.category is not null
     group by p.user_id, v.category
  ),
  shared_taste as (
    select tc.user_id as other, 3 as rank, 'taste'::text as kind, tc.category as ref
      from top_category tc, me
     where tc.rn = 1
       and tc.category = (select category from top_category where user_id = me.uid and rn = 1)
  ),
  candidates as (
    select * from shared_outing
    union all select * from shared_place
    union all select * from shared_taste
  ),
  best as (
    select distinct on (c.other) c.other, c.rank, c.kind, c.ref
      from candidates c
     where c.other is not null
       and c.other not in (select uid from excluded)
       and public.is_profile_public(c.other)
     order by c.other, c.rank
  )
  select b.other, pp.full_name, pp.avatar_url, pp.trust_tier,
         b.kind,
         case b.kind
           when 'outing' then 'You explored together'
           when 'place'  then 'You have both been to ' || coalesce(b.ref, 'the same place')
           when 'taste'  then 'You both explore ' || coalesce(b.ref, 'the same things')
         end,
         b.ref
    from best b
    join public.public_profiles pp on pp.id = b.other
   order by b.rank, pp.full_name
   limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;
grant execute on function public.suggested_explorers(text, integer) to authenticated;

-- ============================================================================
-- 5) ACTIVITY RESPECTS share_activity
--
--    The other half of the same broken promise. `user_settings.share_activity` (default
--    FALSE) is described as "activity visible to others" and was, like profile_visibility,
--    enforced nowhere — get_activity_feed served every followed user's rows regardless.
--
--    Following someone does not override it: the setting is the author's choice, not the
--    follower's. Restated in full here because the block filter from the previous
--    migration lives in the same predicate.
-- ============================================================================
create or replace function public.get_activity_feed(p_limit int default 20, p_before timestamptz default null)
returns table (
  id uuid, actor_id uuid, actor_name text, actor_avatar text, verb text,
  venue_id uuid, event_id uuid, collection_id uuid, subject_id uuid, subject_name text,
  target_title text, target_image text, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select a.id, a.actor_id, ap.full_name, ap.avatar_url, a.verb,
         a.venue_id, a.event_id, a.collection_id, a.subject_id, sp.full_name,
         coalesce(v.name, e.title, c.name)                as target_title,
         coalesce(v.cover_image_url, e.cover_image_url)   as target_image,
         a.created_at
  from public.activity a
  join public.follows f on f.following_id = a.actor_id and f.follower_id = auth.uid()
  left join public.public_profiles ap on ap.id = a.actor_id
  left join public.public_profiles sp on sp.id = a.subject_id
  left join public.venues v       on v.id = a.venue_id
  left join public.events e       on e.id = a.event_id
  left join public.collections c  on c.id = a.collection_id
  where (p_before is null or a.created_at < p_before)
    and not (a.actor_id = any (public.hidden_user_ids()))
    and (a.subject_id is null or not (a.subject_id = any (public.hidden_user_ids())))
    -- The author's own switch. Your own rows always pass, so a private account still
    -- sees its own history.
    and (a.actor_id = auth.uid()
         or coalesce((select s.share_activity from public.user_settings s
                       where s.user_id = a.actor_id), false))
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
grant execute on function public.get_activity_feed(int, timestamptz) to authenticated;

-- ============================================================================
-- 6) INDEXES
--    search_people does a leading-wildcard ILIKE, which no btree can serve. pg_trgm
--    makes it an index scan instead of a sequential one on every keystroke.
-- ============================================================================
do $$
begin
  begin
    execute 'create extension if not exists pg_trgm with schema extensions';
    execute 'create index if not exists profiles_full_name_trgm on public.profiles using gin (full_name extensions.gin_trgm_ops)';
  exception when others then
    -- Not fatal: without the index the search still returns correct results, just with a
    -- sequential scan. Better a working search than a failed migration.
    null;
  end;
end $$;

-- (No index on user_settings(user_id, profile_visibility): user_id is already this
-- table's PRIMARY KEY, so the lookup is served by the PK index. A second index leading
-- with the same column would cost writes and return nothing.)
create index if not exists posts_venue_user_idx on public.posts (venue_id, user_id) where status = 'published';
create index if not exists reviews_venue_user_idx on public.reviews (venue_id, user_id) where status = 'published';
