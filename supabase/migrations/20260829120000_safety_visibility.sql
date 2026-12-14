-- Stage 6A — Blocks, mutes, restrict, and report-a-person.
--
-- The gap this closes is not a feature gap, it is a safety gap. Purday already had
-- reporting (venues, events, organizers, posts) and an earned-messaging gate, but there
-- was no way for one person to become invisible to another. Every prior migration
-- assumed goodwill between users. A platform that puts people in the same physical place
-- cannot assume that.
--
-- The design rule, applied throughout: a block is a DATABASE FACT, not a hidden button.
-- Enforcement lives in RLS and in triggers, so it holds for any client — the app, a curl
-- against PostgREST, or a stale build someone never updated.
--
-- Three primitives, deliberately different in strength:
--
--   BLOCK    symmetric and total. Neither party sees the other's content anywhere,
--            neither can message, follow, like or comment on the other. Existing follow
--            edges are torn down in both directions.
--   MUTE     one-directional and silent. Their content leaves your feeds. They are never
--            told, and nothing else changes — they can still reach you.
--   RESTRICT one-directional. Mute, plus their comments on your posts become visible only
--            to them and to you. Their messages still arrive: that is the whole
--            difference from a block, and it is what makes restrict usable on someone you
--            have to stay civil with.
--
-- APPLY VIA THE SUPABASE SQL EDITOR. Do NOT `db push` (migration history desynced — a
-- push would re-apply the 2026-07-09 batch to production). Idempotent: safe to re-run.
--
-- ORDER: requires posts, stories, follows, direct_messages, reviews/questions/answers and
-- reports. All of those are long applied; this file depends on nothing pending.

-- ============================================================================
-- 1) THE TABLES
-- ============================================================================

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
-- The reverse index matters as much as the primary key: every visibility check also asks
-- "who has blocked ME", which reads the second column.
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

create table if not exists public.user_mutes (
  muter_id   uuid not null references auth.users(id) on delete cascade,
  muted_id   uuid not null references auth.users(id) on delete cascade,
  mode       text not null default 'mute' check (mode in ('mute', 'restrict')),
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  constraint user_mutes_not_self check (muter_id <> muted_id)
);
create index if not exists user_mutes_muted_idx on public.user_mutes (muted_id);

alter table public.user_blocks enable row level security;
alter table public.user_mutes  enable row level security;

-- You may read and write only your OWN block list. Critically you may NOT read the rows
-- where you are the blocked party: learning that you have been blocked is itself a
-- harassment vector, so the row is invisible to its subject.
drop policy if exists "blocks own read"   on public.user_blocks;
create policy "blocks own read"   on public.user_blocks for select using (auth.uid() = blocker_id);
drop policy if exists "blocks own insert" on public.user_blocks;
create policy "blocks own insert" on public.user_blocks for insert with check (auth.uid() = blocker_id);
drop policy if exists "blocks own delete" on public.user_blocks;
create policy "blocks own delete" on public.user_blocks for delete using (auth.uid() = blocker_id);

drop policy if exists "mutes own read"   on public.user_mutes;
create policy "mutes own read"   on public.user_mutes for select using (auth.uid() = muter_id);
drop policy if exists "mutes own insert" on public.user_mutes;
create policy "mutes own insert" on public.user_mutes for insert with check (auth.uid() = muter_id);
drop policy if exists "mutes own update" on public.user_mutes;
create policy "mutes own update" on public.user_mutes for update using (auth.uid() = muter_id) with check (auth.uid() = muter_id);
drop policy if exists "mutes own delete" on public.user_mutes;
create policy "mutes own delete" on public.user_mutes for delete using (auth.uid() = muter_id);

-- ============================================================================
-- 2) THE HELPERS
--
-- Two shapes, for two different jobs:
--
--   is_blocked(a, b)     pairwise, for a trigger deciding a single write.
--   blocked_user_ids()   the whole set, for RLS. This is the important one: it takes no
--                        arguments and is STABLE, so it can be evaluated ONCE per query
--                        as an InitPlan rather than once per row. A per-row
--                        `exists (select ... from user_blocks)` inside a feed policy
--                        would be a correlated subquery on every post scanned; this is a
--                        single small array, built once and probed in memory.
--
--                        THE CALL SHAPE - and a trap. Every call site is written:
--
--                            not (user_id = any (public.blocked_user_ids()))
--
--                        DO NOT rewrite this as `any ((select public.blocked_user_ids()))`.
--                        It looks like the standard Supabase InitPlan trick, and it fails
--                        outright with 42883, `operator does not exist: uuid = uuid[]`,
--                        because ANY has two different grammars:
--
--                            x = ANY (subquery)      -- right side is a SET OF ROWS
--                            x = ANY (array_expr)    -- right side is an ARRAY VALUE
--
--                        A parenthesised SELECT matches the FIRST rule, so Postgres reads
--                        the function's uuid[] return as a single row and compares uuid to
--                        uuid[]. This exact mistake was shipped once and broke the whole
--                        migration on apply.
--
--                        The bare call is unambiguously the array form. The cost is that a
--                        STABLE function in a qual may be re-evaluated per row rather than
--                        hoisted into an InitPlan - real, but here that is two probes
--                        against a table holding a handful of rows, on pages of a few dozen.
--                        A correctness guarantee beats a micro-optimisation that does not
--                        survive contact with the parser.
--
-- All of these are SECURITY DEFINER because a policy on `posts` that reads `user_blocks`
-- would otherwise be subject to user_blocks' own RLS, and recurse.
-- ============================================================================

create or replace function public.is_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_blocks
     where (blocker_id = p_a and blocked_id = p_b)
        or (blocker_id = p_b and blocked_id = p_a)
  );
$$;
grant execute on function public.is_blocked(uuid, uuid) to authenticated;

-- Everyone the caller can no longer see, in EITHER direction. A block hides you from the
-- person you blocked as well: one-way invisibility just announces that they were blocked.
create or replace function public.blocked_user_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct uid), '{}'::uuid[]) from (
    select blocked_id as uid from public.user_blocks where blocker_id = auth.uid()
    union
    select blocker_id as uid from public.user_blocks where blocked_id = auth.uid()
  ) s;
$$;
grant execute on function public.blocked_user_ids() to anon, authenticated;

-- Blocks PLUS mutes: everyone whose content should stay out of the caller's feeds. Used
-- by ranking and discovery surfaces, never as a security boundary — a mute is an
-- editorial preference, and enforcing it at the RLS layer would make a muted person's own
-- profile mysteriously empty when you visited it.
create or replace function public.hidden_user_ids()
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct uid), '{}'::uuid[]) from (
    select blocked_id as uid from public.user_blocks where blocker_id = auth.uid()
    union
    select blocker_id as uid from public.user_blocks where blocked_id = auth.uid()
    union
    select muted_id   as uid from public.user_mutes  where muter_id  = auth.uid()
  ) s;
$$;
grant execute on function public.hidden_user_ids() to anon, authenticated;

-- Does p_owner restrict p_other? Used by the comment visibility rule below.
create or replace function public.is_restricted_by(p_owner uuid, p_other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_mutes
     where muter_id = p_owner and muted_id = p_other and mode = 'restrict'
  );
$$;
grant execute on function public.is_restricted_by(uuid, uuid) to authenticated;

-- ============================================================================
-- 3) THE ACTIONS
--    Blocking is more than inserting a row: it has to sever what already exists, or the
--    block is cosmetic while a live follow edge keeps carrying content across it.
-- ============================================================================

create or replace function public.block_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then raise exception 'cannot block yourself'; end if;

  insert into public.user_blocks (blocker_id, blocked_id)
  values (auth.uid(), p_user)
  on conflict do nothing;

  -- Both directions. A block that leaves a follow edge standing keeps delivering the
  -- blocked person's activity into the feed.
  delete from public.follows
   where (follower_id = auth.uid() and following_id = p_user)
      or (follower_id = p_user and following_id = auth.uid());

  -- A mute is redundant once a block exists, and leaving it behind would mean it
  -- silently survived the unblock.
  delete from public.user_mutes
   where (muter_id = auth.uid() and muted_id = p_user)
      or (muter_id = p_user and muted_id = auth.uid());
end $$;
grant execute on function public.block_user(uuid) to authenticated;

create or replace function public.unblock_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user;
end $$;
grant execute on function public.unblock_user(uuid) to authenticated;

create or replace function public.mute_user(p_user uuid, p_mode text default 'mute')
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_user = auth.uid() then raise exception 'cannot mute yourself'; end if;
  if p_mode not in ('mute', 'restrict') then raise exception 'bad mute mode'; end if;
  insert into public.user_mutes (muter_id, muted_id, mode)
  values (auth.uid(), p_user, p_mode)
  on conflict (muter_id, muted_id) do update set mode = excluded.mode;
end $$;
grant execute on function public.mute_user(uuid, text) to authenticated;

create or replace function public.unmute_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.user_mutes where muter_id = auth.uid() and muted_id = p_user;
end $$;
grant execute on function public.unmute_user(uuid) to authenticated;

-- One call for the whole relationship, so a profile screen renders its menu without three
-- round trips. Note what is NOT returned: whether p_user has blocked the caller.
create or replace function public.relationship_with(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'blocked',    exists (select 1 from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user),
    'muted',      exists (select 1 from public.user_mutes where muter_id = auth.uid() and muted_id = p_user and mode = 'mute'),
    'restricted', exists (select 1 from public.user_mutes where muter_id = auth.uid() and muted_id = p_user and mode = 'restrict'),
    'following',  exists (select 1 from public.follows where follower_id = auth.uid() and following_id = p_user)
  );
$$;
grant execute on function public.relationship_with(uuid) to authenticated;

-- The block list, resolved for the Settings screen. Mutes ride along so one screen can
-- present the whole "people you have hidden" picture.
create or replace function public.list_hidden_people()
returns table (user_id uuid, full_name text, avatar_url text, relation text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.blocked_id, p.full_name, p.avatar_url, 'block'::text, b.created_at
    from public.user_blocks b
    left join public.public_profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
  union all
  select m.muted_id, p.full_name, p.avatar_url, m.mode, m.created_at
    from public.user_mutes m
    left join public.public_profiles p on p.id = m.muted_id
   where m.muter_id = auth.uid()
  order by created_at desc;
$$;
grant execute on function public.list_hidden_people() to authenticated;

-- ============================================================================
-- 4) READ ENFORCEMENT — RLS
--
-- Each policy below is the ORIGINAL predicate, unchanged, AND-ed with a block filter.
-- Re-stating the original rather than layering a second policy is deliberate: multiple
-- PERMISSIVE policies on one command are OR-ed together, so an added policy would WIDEN
-- access instead of narrowing it. The block has to live inside the existing predicate.
--
-- `not (col = any (public.blocked_user_ids()))` is null-safe here because every one of
-- these columns is NOT NULL, and for an anonymous caller the array is empty, so guests
-- keep seeing public content exactly as before.
-- ============================================================================

-- POSTS — the feed, profile grids, experience posts.
drop policy if exists "posts readable" on public.posts;
create policy "posts readable" on public.posts for select using (
  (status = 'published' or auth.uid() = user_id)
  and not (user_id = any (public.blocked_user_ids()))
);

-- STORIES — the 24h ring. Expiry filter preserved verbatim.
drop policy if exists "stories readable" on public.stories;
create policy "stories readable" on public.stories for select using (
  auth.uid() is not null
  and expires_at > now()
  and not (user_id = any (public.blocked_user_ids()))
);

-- POST COMMENTS — blocks, plus the restrict rule: a restricted person's comment on your
-- post is visible only to them and to you, so the thread stays civil in public without
-- anyone being told they were restricted.
drop policy if exists "post_comments readable" on public.post_comments;
create policy "post_comments readable" on public.post_comments for select using (
  auth.uid() is not null
  and not (user_id = any (public.blocked_user_ids()))
  and (
    auth.uid() = user_id
    or not public.is_restricted_by(
         (select p.user_id from public.posts p where p.id = post_comments.post_id),
         post_comments.user_id)
    or auth.uid() = (select p.user_id from public.posts p where p.id = post_comments.post_id)
  )
);

drop policy if exists "post_likes readable" on public.post_likes;
create policy "post_likes readable" on public.post_likes for select using (
  auth.uid() is not null and not (user_id = any (public.blocked_user_ids()))
);

drop policy if exists "story_likes readable" on public.story_likes;
create policy "story_likes readable" on public.story_likes for select using (
  auth.uid() is not null and not (user_id = any (public.blocked_user_ids()))
);

-- FOLLOWS — keeps blocked people out of follower/following lists and out of the
-- "travelers" style surfaces that read the graph directly.
drop policy if exists "follows readable" on public.follows;
create policy "follows readable" on public.follows for select using (
  auth.uid() is not null
  and not (follower_id = any (public.blocked_user_ids()))
  and not (following_id = any (public.blocked_user_ids()))
);

-- COMMUNITY CONTENT — reviews, questions, answers. The venue's own rating rollup is
-- trigger-maintained on the venue row and is not affected, so a block changes what you
-- read, never the venue's score.
drop policy if exists "reviews read" on public.reviews;
create policy "reviews read" on public.reviews for select using (
  (status = 'published' or auth.uid() = user_id)
  and not (user_id = any (public.blocked_user_ids()))
);

drop policy if exists "questions read" on public.questions;
create policy "questions read" on public.questions for select using (
  (status = 'published' or auth.uid() = user_id)
  and not (user_id = any (public.blocked_user_ids()))
);

drop policy if exists "answers read" on public.answers;
create policy "answers read" on public.answers for select using (
  not (user_id = any (public.blocked_user_ids()))
);

-- DIRECT MESSAGES — the thread disappears for both parties on a block. The history is
-- retained (rows are never deleted, so moderation can still read them via an admin path);
-- it simply stops being reachable by either participant.
drop policy if exists "dm participant read" on public.direct_messages;
create policy "dm participant read" on public.direct_messages for select using (
  (auth.uid() = sender_id or auth.uid() = recipient_id)
  and not (sender_id = any (public.blocked_user_ids()))
  and not (recipient_id = any (public.blocked_user_ids()))
);

-- TRIP MESSAGES — a shared outing is not dissolved by a block: the host invited both
-- people and removing someone from a roster would rewrite the plan. What changes is that
-- you stop seeing their messages in the workspace chat.
--
-- The `or is_trip_public(...)` half is carried over from 20260703280000_public_social,
-- which widened this policy after the coordination engine first defined it. Restating the
-- coordination-engine version alone would have silently closed public-trip chat.
-- `user_id is null` is the AI curator's own messages, which have no author to block.
drop policy if exists "trip_messages read" on public.trip_messages;
create policy "trip_messages read" on public.trip_messages for select using (
  (public.is_trip_participant(trip_id) or public.is_trip_public(trip_id))
  and (user_id is null or not (user_id = any (public.blocked_user_ids())))
);

-- PUBLIC TRIPS — the blueprint shelf calls list_blueprints(), which filters. The TABLE
-- did not, so a direct PostgREST read of collaborative_trips still returned a blocked
-- person's public outings. Filtering only the `is_public` branch is deliberate: a trip
-- you actually share with someone must stay readable to you both after a block, because
-- removing it would silently delete a plan other people are relying on.
drop policy if exists "trips read participant or public" on public.collaborative_trips;
create policy "trips read participant or public" on public.collaborative_trips
  for select using (
    public.is_trip_participant(id)
    or (is_public and not (created_by = any (public.blocked_user_ids())))
  );

-- PUBLIC COLLECTIONS — same shape, same reason: shared-collection links are a discovery
-- surface, and a blocked person's shelf should not appear on it.
drop policy if exists "public collections readable" on public.collections;
create policy "public collections readable" on public.collections
  for select using (is_public = true and not (user_id = any (public.blocked_user_ids())));

-- The long tail: three tables whose policies were `true` or "any signed-in user" and
-- which carry a user_id. None of them is sensitive on its own — a helpful-vote, a badge,
-- a blueprint rating — but each one is a way to confirm that a specific person is active,
-- and "reachable only if you know their uuid" is not a boundary when list_blueprints and
-- public_profiles hand out uuids.
drop policy if exists "reactions read" on public.review_reactions;
create policy "reactions read" on public.review_reactions
  for select using (not (user_id = any (public.blocked_user_ids())));

drop policy if exists "badges read" on public.user_badges;
create policy "badges read" on public.user_badges
  for select using (not (user_id = any (public.blocked_user_ids())));

-- Guarded: trip_ratings ships in 20260722120000_blueprints, which IS applied, but the
-- guard keeps this file runnable against a database where it is not.
do $$
begin
  if to_regclass('public.trip_ratings') is not null then
    execute 'drop policy if exists "trip_ratings readable" on public.trip_ratings';
    execute $p$
      create policy "trip_ratings readable" on public.trip_ratings
        for select using (auth.uid() is not null and not (user_id = any (public.blocked_user_ids())))
    $p$;
  end if;
end $$;

-- TRIP PRESENCE — same reasoning as trip_messages: the shared outing survives a block,
-- but the two people stop seeing each other inside it. Without this a blocked participant
-- still watches your live status move from "on my way" to "arrived", which is a running
-- commentary on your evening delivered to exactly the person you blocked.
--
-- Guarded by to_regclass so this migration stays independently applicable: the presence
-- table ships in 20260802120000_live_outing, and if that has not been applied yet this
-- block is skipped rather than aborting the whole file.
do $$
begin
  if to_regclass('public.trip_presence') is not null then
    -- Two separate EXECUTEs on purpose: one command string per call, so this does not
    -- depend on multi-statement behaviour inside plpgsql EXECUTE.
    execute 'drop policy if exists "presence readable by participants" on public.trip_presence';
    execute $p$
      create policy "presence readable by participants" on public.trip_presence
        for select using (
          exists (select 1 from public.trip_participants tp
                   where tp.trip_id = trip_presence.trip_id and tp.user_id = auth.uid())
          and not (user_id = any (public.blocked_user_ids()))
        )
    $p$;
  end if;
end $$;

-- ============================================================================
-- 5) WRITE ENFORCEMENT — triggers
--
-- RLS above stops a blocked person's content being READ. These stop it being WRITTEN at
-- you in the first place, which is what keeps a notification from firing. Without them a
-- blocked user could still like your post: the like row would be invisible, but the
-- counter trigger and the notification generator would both have already run.
-- ============================================================================

create or replace function public.guard_block_dm() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_blocked(new.sender_id, new.recipient_id) then
    raise exception 'This conversation is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
-- Name matters: BEFORE triggers fire in alphabetical order, and 'trg_dm_block_guard'
-- sorts before 'trg_enforce_explorer_chat', so a blocked sender is refused before the
-- earned-chat gate ever runs and cannot learn anything from which error comes back.
drop trigger if exists trg_dm_block_guard on public.direct_messages;
create trigger trg_dm_block_guard before insert on public.direct_messages
  for each row execute function public.guard_block_dm();

create or replace function public.guard_block_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_blocked(new.follower_id, new.following_id) then
    raise exception 'This account is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_follow_block_guard on public.follows;
create trigger trg_follow_block_guard before insert on public.follows
  for each row execute function public.guard_block_follow();

-- Interactions with a specific piece of content: the block is between the actor and the
-- content's OWNER, which has to be looked up.
create or replace function public.guard_block_post_interaction() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select p.user_id into v_owner from public.posts p where p.id = new.post_id;
  if v_owner is not null and public.is_blocked(new.user_id, v_owner) then
    raise exception 'This post is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_post_like_block_guard on public.post_likes;
create trigger trg_post_like_block_guard before insert on public.post_likes
  for each row execute function public.guard_block_post_interaction();
drop trigger if exists trg_post_comment_block_guard on public.post_comments;
create trigger trg_post_comment_block_guard before insert on public.post_comments
  for each row execute function public.guard_block_post_interaction();

create or replace function public.guard_block_story_like() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select s.user_id into v_owner from public.stories s where s.id = new.story_id;
  if v_owner is not null and public.is_blocked(new.user_id, v_owner) then
    raise exception 'This story is unavailable.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_story_like_block_guard on public.story_likes;
create trigger trg_story_like_block_guard before insert on public.story_likes
  for each row execute function public.guard_block_story_like();

-- ============================================================================
-- 6) DEFINER RPCs
--
-- These bypass RLS by construction, so section 4 does not reach them. Each one gets an
-- explicit filter. This is the easy thing to forget: the feed looks correctly filtered
-- while the RPC-backed surfaces beside it are not.
-- ============================================================================

-- Activity feed: mutes apply here as well as blocks — it is a feed, and a mute is
-- precisely a request to stop seeing someone in one.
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
    -- A 'followed' row names a second person; hide it if THEY are the hidden one.
    and (a.subject_id is null or not (a.subject_id = any (public.hidden_user_ids())))
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
grant execute on function public.get_activity_feed(int, timestamptz) to authenticated;

-- Follow stats: the counts stay global (they are a property of that account, not of the
-- viewer), but `is_following` must never report an edge across a block — block_user
-- deletes those edges, so this is belt-and-braces against a stale read.
create or replace function public.get_follow_stats(p_user uuid)
returns table (followers int, following int, is_following boolean)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.follows where following_id = p_user)::int,
    (select count(*) from public.follows where follower_id = p_user)::int,
    exists (
      select 1 from public.follows
       where follower_id = auth.uid() and following_id = p_user
    ) and not public.is_blocked(auth.uid(), p_user);
$$;
grant execute on function public.get_follow_stats(uuid) to anon, authenticated;

-- Blueprints browse: a blocked person's public itinerary leaves the shelf.
create or replace function public.list_blueprints(p_market text default null, p_limit int default 30)
returns table (
  id uuid, title text, market text, start_date date, end_date date, created_by uuid, created_at timestamptz,
  item_count int, rating_avg numeric, rating_count int, clone_count int,
  cover_url text, creator_name text, creator_avatar text
)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.market, t.start_date, t.end_date, t.created_by, t.created_at,
    coalesce((select count(*) from public.trip_items ti where ti.trip_id = t.id), 0)::int as item_count,
    coalesce(t.rating_avg, 0) as rating_avg,
    coalesce(t.rating_count, 0) as rating_count,
    coalesce(t.clone_count, 0) as clone_count,
    (select coalesce(v.cover_image_url, e.cover_image_url)
       from public.trip_items ti
       left join public.venues v on v.id = ti.venue_id
       left join public.events e on e.id = ti.event_id
       where ti.trip_id = t.id
       order by ti.day_date nulls last, ti.sort_order
       limit 1) as cover_url,
    pp.full_name  as creator_name,
    pp.avatar_url as creator_avatar
  from public.collaborative_trips t
  left join public.public_profiles pp on pp.id = t.created_by
  where t.is_public = true
    and (p_market is null or t.market = p_market or t.market is null)
    and (t.created_by is null or not (t.created_by = any (public.hidden_user_ids())))
  order by coalesce(t.rating_avg, 0) desc, t.created_at desc
  limit least(greatest(p_limit, 1), 100);
$$;
grant execute on function public.list_blueprints(text, int) to anon, authenticated;

-- Live Pulse: the city's heartbeat must not count people you cannot see. Without this a
-- blocked person's live post still inflates the number on your screen — a small leak, but
-- it is still information about them reaching you.
create or replace function public.live_pulse(
  p_market      text default null,
  p_lat         double precision default null,
  p_lng         double precision default null,
  p_radius_m    integer default 25000,
  p_window_mins integer default 180
) returns table (category text, n integer)
language sql stable security definer set search_path = public as $$
  with pt as (
    select case when p_lat is not null and p_lng is not null
                then st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography end as g
  )
  select coalesce(v.category, e.category, 'other')::text, count(*)::int
    from public.posts p
    left join public.venues v on v.id = p.venue_id
    left join public.events e on e.id = p.event_id
    left join public.venues ev on ev.id = e.venue_id
    cross join pt
   where p.status = 'published'
     and p.experience_type in ('live', 'on_the_way')
     and p.created_at >= now() - make_interval(mins => greatest(1, p_window_mins))
     and (p_market is null or p.market = p_market or p.market is null)
     and not (p.user_id = any (public.hidden_user_ids()))
     and (
       pt.g is null
       or coalesce(v.location, ev.location) is null
       or st_dwithin(coalesce(v.location, ev.location), pt.g, p_radius_m)
     )
   group by 1
   order by 2 desc;
$$;
grant execute on function public.live_pulse(text, double precision, double precision, integer, integer) to anon, authenticated;

-- ============================================================================
-- 6b) LOCATION RETENTION
--
-- `user_radar_positions` is the ONLY place Purday stores a person's coordinates. It is
-- own-rows-only under RLS, it is written solely by evaluate_radar_proximity (which
-- refuses to evaluate anyone but the caller), and no query anywhere returns one user's
-- position to another — radar matches venues and events, never people.
--
-- What it did not have is an end. A row written once sat there forever, so an account
-- that opened the app in a particular street in 2026 still carried that street in 2027.
-- Precise coordinates with unbounded retention is the sort of thing that is nobody's
-- problem right up until a database is compromised.
--
-- Pruned by a statement-level trigger on the table's own writes rather than a scheduler:
-- there is no cron in this project, and a retention rule that depends on infrastructure
-- nobody has set up is a retention rule that does not run. This one cannot drift, because
-- the only way to add a row is to also run the cleanup.
create or replace function public.prune_radar_positions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.user_radar_positions where updated_at < now() - interval '7 days';
  return null;
end $$;

do $$
begin
  if to_regclass('public.user_radar_positions') is not null then
    execute 'drop trigger if exists trg_prune_radar_positions on public.user_radar_positions';
    execute $p$
      create trigger trg_prune_radar_positions
        after insert or update on public.user_radar_positions
        for each statement execute function public.prune_radar_positions()
    $p$;
  end if;
end $$;

-- ============================================================================
-- 7) REPORTING A PERSON
--    The reports table already carries venue / event / organizer / post targets and an
--    admin status workflow. A person is one more target, not a second system.
-- ============================================================================

alter table public.reports add column if not exists reported_user_id uuid references auth.users(id) on delete cascade;
create index if not exists idx_reports_user on public.reports (reported_user_id);

alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('venue', 'event', 'organizer', 'post', 'user'));

alter table public.reports drop constraint if exists reports_one_target;
alter table public.reports add constraint reports_one_target
  check (num_nonnulls(venue_id, event_id, organizer_id, post_id, reported_user_id) = 1);

-- You cannot report yourself, and a report is not a channel to the person reported.
alter table public.reports drop constraint if exists reports_not_self;
alter table public.reports add constraint reports_not_self
  check (reported_user_id is null or reported_user_id <> reporter_id);

-- Reporting someone is very often the same gesture as wanting them gone. Doing both in
-- one server-side call means the block cannot fail silently after the report succeeded.
create or replace function public.report_and_block(
  p_user uuid, p_reason text, p_details text default null, p_market text default null,
  p_block boolean default true
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if p_user is null or p_user = auth.uid() then raise exception 'cannot report yourself'; end if;
  if p_reason not in ('scam', 'abuse', 'incorrect_details', 'safety', 'spam', 'other') then
    raise exception 'bad reason';
  end if;

  insert into public.reports (reporter_id, target_type, reported_user_id, reason, details, market)
  values (auth.uid(), 'user', p_user, p_reason, nullif(btrim(coalesce(p_details, '')), ''), p_market)
  returning id into v_id;

  if p_block then perform public.block_user(p_user); end if;
  return v_id;
end $$;
grant execute on function public.report_and_block(uuid, text, text, text, boolean) to authenticated;

-- ============================================================================
-- 8) ABUSE RATE LIMIT (spec §28)
--
--    A block stops one person. This stops one account spraying many.
--
--    It is a FAN-OUT limit, not a message-rate limit, and the distinction is the whole
--    design: it counts DISTINCT RECIPIENTS in the last hour, so a long conversation with
--    one person is never throttled no matter how fast it moves, while an account opening
--    threads with 20 strangers an hour is. Throttling messages-per-hour would have
--    punished exactly the behaviour the product wants and barely inconvenienced a
--    spammer, who sends one message each to very many people.
--
--    The existing `enforce_explorer_chat` gate already makes a cold open cost something
--    to earn; this bounds how fast an account that HAS earned it can spend that.
-- ============================================================================

create or replace function public.guard_dm_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_recipients int; c_max constant int := 20;
begin
  select count(distinct m.recipient_id) into v_recipients
    from public.direct_messages m
   where m.sender_id = new.sender_id
     and m.created_at > now() - interval '1 hour'
     and m.recipient_id <> new.recipient_id;   -- a reply to someone already in the window is free

  if v_recipients >= c_max then
    raise exception 'You are messaging too many new people too quickly. Try again later.'
      using errcode = '42901';
  end if;
  return new;
end $$;
drop trigger if exists trg_dm_rate_limit on public.direct_messages;
create trigger trg_dm_rate_limit before insert on public.direct_messages
  for each row execute function public.guard_dm_rate_limit();
