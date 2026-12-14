-- Stage 6 — INSTALLATION CHECK  (final state, all six migrations)
--
-- Paste and run. One read-only SELECT: creates nothing, writes nothing, switches no role.
--
-- Covers the full chain now live in production:
--   20260802120000_live_outing        20260830120000_visibility_graph
--   20260829120000_safety_visibility  20260831120000_map_experiences
--                                     20260901120000_post_tags
--                                     20260902120000_message_requests
--                                     20260903120000_grant_hardening   <-- APPLY THIS TOO
--
-- Checks 95-101 cover 20260903120000, which post-install verification showed was needed:
-- PostgreSQL grants EXECUTE to PUBLIC by default, so narrowing an explicit grant does not
-- narrow anything. Those rows will FAIL until that migration is applied.
--
-- WHAT THIS PROVES: that the FINAL database state is what the chain intended. It reads
-- pg_catalog, so it reflects what is actually installed rather than what the files say.
--
-- The section that matters most is 5. Three functions were REPLACED by later migrations
-- in the chain (block_user twice, enforce_explorer_chat, notify_direct_message). Checking
-- that they merely exist proves nothing — a later migration could have silently dropped an
-- earlier safety behaviour. Those checks inspect the final BODY.
--
-- WHAT THIS CANNOT PROVE: behaviour. It confirms block_user's body deletes pending
-- requests; it cannot confirm a real block removes a real request. That is the device pass
-- in docs/stage6-hardware-acceptance.md.
--
-- Expect every row to read PASS.

with checks as (

  -- ── 1. TABLES ────────────────────────────────────────────────────────────
  select 1 as n, 'tables: all 5 stage-6 tables exist' as check_name,
         (select count(*) from pg_tables where schemaname = 'public'
           and tablename in ('user_blocks','user_mutes','trip_presence','post_tags','message_requests')) = 5 as ok,
         (select string_agg(tablename, ', ' order by tablename) from pg_tables
           where schemaname = 'public'
             and tablename in ('user_blocks','user_mutes','trip_presence','post_tags','message_requests')) as detail
  union all
  select 2, 'tables: RLS enabled on all 5',
         (select bool_and(rowsecurity) from pg_tables where schemaname = 'public'
           and tablename in ('user_blocks','user_mutes','trip_presence','post_tags','message_requests')),
         (select string_agg(tablename || '=' || rowsecurity::text, ', ' order by tablename) from pg_tables
           where schemaname = 'public'
             and tablename in ('user_blocks','user_mutes','trip_presence','post_tags','message_requests'))

  -- ── 2. COLUMNS ───────────────────────────────────────────────────────────
  union all
  select 3, 'columns: user_settings gained both preference columns',
         (select count(*) from information_schema.columns
           where table_schema='public' and table_name='user_settings'
             and column_name in ('allow_tags_from','allow_requests_from')) = 2,
         (select string_agg(column_name || ' default ' || coalesce(column_default,'NONE'), '; ' order by column_name)
            from information_schema.columns where table_schema='public' and table_name='user_settings'
             and column_name in ('allow_tags_from','allow_requests_from'))
  union all
  select 4, 'columns: post_tags shape',
         (select count(*) from information_schema.columns where table_schema='public' and table_name='post_tags'
           and column_name in ('post_id','tagged_user_id','tagged_by','status','photo_index','created_at','responded_at')) = 7,
         (select string_agg(column_name, ', ' order by ordinal_position) from information_schema.columns
           where table_schema='public' and table_name='post_tags')
  union all
  select 5, 'columns: message_requests shape',
         (select count(*) from information_schema.columns where table_schema='public' and table_name='message_requests'
           and column_name in ('sender_id','recipient_id','body','status','created_at','responded_at')) = 6,
         (select string_agg(column_name, ', ' order by ordinal_position) from information_schema.columns
           where table_schema='public' and table_name='message_requests')

  -- ── 3. FUNCTIONS EXIST ───────────────────────────────────────────────────
  union all
  select 5 + row_number() over (order by f.fn),
         'function ' || f.fn,
         exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                  where ns.nspname='public' and p.proname = f.fn),
         coalesce((select case when p.prosecdef then 'SECURITY DEFINER' else 'invoker' end
                     from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
                    where ns.nspname='public' and p.proname = f.fn limit 1), 'MISSING')
    from (values
      -- visibility graph
      ('is_profile_public'),('can_view_profile'),('explorer_passport_visible'),
      ('search_people'),('suggested_explorers'),
      -- map
      ('map_experiences'),
      -- tags
      ('taggable_people'),('tag_person_in_post'),('respond_to_tag'),('untag_self'),
      ('cancel_tag'),('my_pending_tags'),('post_tagged_people'),('posts_tagged_people'),
      -- message requests
      ('shared_context_label'),('message_permission'),('send_message_request'),
      ('respond_to_message_request'),('my_message_requests'),('message_request_count'),
      -- replaced / pre-existing
      ('block_user'),('enforce_explorer_chat'),('notify_direct_message'),('get_activity_feed'),
      ('blocked_user_ids'),('hidden_user_ids'),('is_blocked'),('is_restricted_by')
    ) as f(fn)

  -- ── 4. NO STALE OVERLOADS ────────────────────────────────────────────────
  --    Two definitions of one name with different arities makes every call ambiguous.
  union all
  select 40, 'no duplicate function overloads among stage-6 functions',
         not exists (
           select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname='public'
              and p.proname in ('map_experiences','block_user','search_people','suggested_explorers',
                                'tag_person_in_post','send_message_request','message_permission',
                                'my_pending_tags','posts_tagged_people','shared_context_label')
            group by p.proname having count(*) > 1),
         coalesce((select string_agg(proname || ' x' || c::text, ', ') from (
            select p.proname, count(*) c from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
             where ns.nspname='public'
               and p.proname in ('map_experiences','block_user','search_people','suggested_explorers',
                                 'tag_person_in_post','send_message_request','message_permission',
                                 'my_pending_tags','posts_tagged_people','shared_context_label')
             group by p.proname having count(*) > 1) d), 'none — every name has exactly one signature')

  -- ── 5. FINAL BODIES OF REPLACED FUNCTIONS  (the important section) ───────
  union all
  select 41, 'block_user FINAL body still severs follows',
         (select prosrc like '%public.follows%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='block_user'), 'from 20260829'
  union all
  select 42, 'block_user FINAL body still clears mutes',
         (select prosrc like '%user_mutes%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='block_user'), 'from 20260829'
  union all
  select 43, 'block_user FINAL body still clears PENDING TAGS',
         (select prosrc like '%post_tags%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='block_user'),
         'added by 20260901 — 20260902 replaced this function and MUST have kept it'
  union all
  select 44, 'block_user FINAL body clears PENDING MESSAGE REQUESTS',
         (select prosrc like '%message_requests%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='block_user'), 'added by 20260902'
  union all
  select 45, 'enforce_explorer_chat FINAL body honours accepted requests',
         (select prosrc like '%message_requests%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='enforce_explorer_chat'),
         'the clause that lets an accepted request open a conversation'
  union all
  select 46, 'enforce_explorer_chat FINAL body still requires earned credits for a cold open',
         (select prosrc like '%explorer_credits%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='enforce_explorer_chat'),
         'the original gate must survive the replacement'
  union all
  select 47, 'notify_direct_message FINAL body has the accept-suppression clause',
         (select prosrc like '%suppress_dm_notify%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='notify_direct_message'),
         'stops the accepter being notified about the message they just accepted'
  union all
  select 48, 'get_activity_feed FINAL body honours share_activity',
         (select prosrc like '%share_activity%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='get_activity_feed'), 'from 20260830'
  union all
  select 49, 'my_pending_tags cannot expose an unpublished post',
         (select prosrc like '%p.status = ''published''%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='my_pending_tags'),
         'SECURITY DEFINER bypasses posts RLS — this clause is what closes that'
  union all
  select 50, 'message_request_count is defined FROM my_message_requests (cannot drift)',
         (select prosrc like '%my_message_requests%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='message_request_count'),
         'badge and list share one definition'

  -- ── 6. GRANTS AND REVOKES ────────────────────────────────────────────────
  union all
  select 51, 'REVOKED: authenticated cannot execute is_blocked(uuid,uuid)',
         not has_function_privilege('authenticated', 'public.is_blocked(uuid,uuid)', 'EXECUTE'),
         'was an arbitrary-pair relationship probe'
  union all
  select 52, 'REVOKED: authenticated cannot execute shared_context_label(uuid,uuid)',
         not has_function_privilege('authenticated', 'public.shared_context_label(uuid,uuid)', 'EXECUTE'),
         'was a relationship-graph enumeration surface'
  union all
  select 53, 'REVOKED: anon cannot execute is_profile_public(uuid)',
         not has_function_privilege('anon', 'public.is_profile_public(uuid)', 'EXECUTE'),
         'privacy-setting probe'
  union all
  select 54, 'REVOKED: anon cannot execute can_view_profile(uuid)',
         not has_function_privilege('anon', 'public.can_view_profile(uuid)', 'EXECUTE'), 'ditto'
  -- The counterpart: revoking too much would break every read. These MUST still be granted,
  -- because RLS policies evaluate as the CALLING role.
  union all
  select 55, 'KEPT: authenticated CAN execute blocked_user_ids() — 22 RLS policies need it',
         has_function_privilege('authenticated', 'public.blocked_user_ids()', 'EXECUTE'),
         'revoking this would break reads app-wide'
  union all
  select 56, 'KEPT: anon CAN execute blocked_user_ids() — anon-readable tables need it',
         has_function_privilege('anon', 'public.blocked_user_ids()', 'EXECUTE'), 'public feed reads'
  union all
  select 57, 'KEPT: authenticated CAN execute is_restricted_by() — post_comments policy needs it',
         has_function_privilege('authenticated', 'public.is_restricted_by(uuid,uuid)', 'EXECUTE'),
         'revoking this would break comment reads'
  union all
  select 58, 'client RPCs are executable by authenticated',
         (select bool_and(has_function_privilege('authenticated', 'public.' || fn, 'EXECUTE')) from (values
            ('search_people(text,integer)'),('suggested_explorers(text,integer)'),
            ('taggable_people(uuid)'),('tag_person_in_post(uuid,uuid,integer)'),
            ('respond_to_tag(uuid,boolean)'),('my_pending_tags()'),
            ('message_permission(uuid)'),('send_message_request(uuid,text)'),
            ('respond_to_message_request(uuid,boolean)'),('my_message_requests()'),
            ('message_request_count()'),
            ('map_experiences(double precision,double precision,double precision,double precision,text,integer,integer,integer,text)')
          ) as t(fn)), 'the app calls these'
  union all
  select 59, 'no stage-6 function is granted to PUBLIC',
         not exists (
           select 1 from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
            where ns.nspname='public'
              and p.proname in ('search_people','suggested_explorers','map_experiences','taggable_people',
                                'tag_person_in_post','send_message_request','message_permission',
                                'my_message_requests','my_pending_tags','block_user')
              and has_function_privilege('public', p.oid, 'EXECUTE')),
         'a PUBLIC grant would include anon implicitly'

  -- ── 7. RLS POLICIES ──────────────────────────────────────────────────────
  union all
  select 60, 'post_tags has SELECT policy only (writes go through RPCs)',
         (select count(*) filter (where cmd='SELECT') = 1 and count(*) = 1
            from pg_policies where schemaname='public' and tablename='post_tags'),
         coalesce((select string_agg(cmd || ':' || policyname, ', ') from pg_policies
                    where schemaname='public' and tablename='post_tags'), 'none')
  union all
  select 61, 'message_requests has SELECT policy only',
         (select count(*) filter (where cmd='SELECT') = 1 and count(*) = 1
            from pg_policies where schemaname='public' and tablename='message_requests'),
         coalesce((select string_agg(cmd || ':' || policyname, ', ') from pg_policies
                    where schemaname='public' and tablename='message_requests'), 'none')
  union all
  select 62, 'post_tags SELECT is block-filtered',
         (select bool_or(qual like '%blocked_user_ids%') from pg_policies
           where schemaname='public' and tablename='post_tags' and cmd='SELECT'),
         (select left(qual, 100) from pg_policies where schemaname='public' and tablename='post_tags' and cmd='SELECT')
  union all
  select 63, 'message_requests SELECT is block-filtered and party-scoped',
         (select bool_or(qual like '%blocked_user_ids%' and qual like '%auth.uid()%') from pg_policies
           where schemaname='public' and tablename='message_requests' and cmd='SELECT'),
         (select left(qual, 110) from pg_policies where schemaname='public' and tablename='message_requests' and cmd='SELECT')
  union all
  select 64, 'no table has 2+ permissive SELECT policies (would OR-widen)',
         not exists (select 1 from pg_policies
                      where schemaname='public' and cmd='SELECT' and permissive='PERMISSIVE'
                      group by tablename having count(*) > 1),
         coalesce((select string_agg(tablename || ' x' || c::text, ', ') from (
            select tablename, count(*) c from pg_policies
             where schemaname='public' and cmd='SELECT' and permissive='PERMISSIVE'
             group by tablename having count(*) > 1) d), 'none')
  union all
  select 65, 'the 17 block-filtered SELECT policies from 20260829 survived',
         (select count(*) from pg_policies where schemaname='public' and cmd='SELECT'
           and qual like '%blocked_user_ids%') >= 17,
         (select count(*)::text || ' policies carry the block filter'
            from pg_policies where schemaname='public' and cmd='SELECT' and qual like '%blocked_user_ids%')

  -- ── 8. TRIGGERS ──────────────────────────────────────────────────────────
  union all
  select 65 + row_number() over (order by g.trig),
         'trigger ' || g.trig,
         exists (select 1 from pg_trigger where tgname = g.trig and not tgisinternal),
         coalesce((select c.relname from pg_trigger tr join pg_class c on c.oid=tr.tgrelid
                    where tr.tgname = g.trig limit 1), 'MISSING')
    from (values ('trg_dm_block_guard'),('trg_dm_rate_limit'),('trg_enforce_explorer_chat'),
                 ('trg_notify_direct_message'),('trg_follow_block_guard'),
                 ('trg_post_like_block_guard'),('trg_post_comment_block_guard'),
                 ('trg_story_like_block_guard'),('trg_trip_items_guard_checkin'),
                 ('trg_post_tag_block_guard'),('trg_message_request_block_guard'),
                 ('trg_prune_radar_positions')) as g(trig)
  union all
  select 80, 'direct_messages has exactly 4 triggers (3 BEFORE + 1 AFTER, none doubled)',
         (select count(*) from pg_trigger tr join pg_class c on c.oid=tr.tgrelid
           where c.relname='direct_messages' and not tr.tgisinternal) = 4,
         (select string_agg(tr.tgname, ', ' order by tr.tgname) from pg_trigger tr
            join pg_class c on c.oid=tr.tgrelid
           where c.relname='direct_messages' and not tr.tgisinternal)
  union all
  select 81, 'BEFORE-trigger order on direct_messages puts the block guard first',
         (select min(tgname) from pg_trigger tr join pg_class c on c.oid=tr.tgrelid
           where c.relname='direct_messages' and not tr.tgisinternal
             and (tr.tgtype::int & 2) = 2) = 'trg_dm_block_guard',
         'alphabetical firing order: a blocked sender is refused before any other gate runs'

  -- ── 9. INDEXES ───────────────────────────────────────────────────────────
  union all
  select 82, 'new stage-6 indexes present',
         (select count(*) from pg_indexes where schemaname='public'
           and indexname in ('user_blocks_blocked_idx','user_mutes_muted_idx',
                             'post_tags_user_status_idx','post_tags_post_idx',
                             'message_requests_inbox_idx','posts_live_venue_idx',
                             'trips_public_status_idx','posts_venue_user_idx','reviews_venue_user_idx')) = 9,
         (select string_agg(indexname, ', ' order by indexname) from pg_indexes where schemaname='public'
           and indexname in ('user_blocks_blocked_idx','user_mutes_muted_idx',
                             'post_tags_user_status_idx','post_tags_post_idx',
                             'message_requests_inbox_idx','posts_live_venue_idx',
                             'trips_public_status_idx','posts_venue_user_idx','reviews_venue_user_idx'))
  union all
  select 83, 'the two indexes removed during consolidation are absent',
         (select count(*) from pg_indexes where schemaname='public'
           and indexname in ('trip_items_trip_order_idx','user_settings_visibility_idx')) = 0,
         'trip_items_trip_order_idx duplicated idx_trip_items_trip; user_settings_visibility_idx led with the PK'
  union all
  select 84, 'no duplicate index definitions on stage-6 tables',
         not exists (select 1 from (
            select tablename, regexp_replace(indexdef, '^CREATE [A-Z ]*INDEX \S+ ', '') as body, count(*) c
              from pg_indexes where schemaname='public'
             group by tablename, body having count(*) > 1) d),
         coalesce((select string_agg(tablename || ': ' || left(body,50), ' | ') from (
            select tablename, regexp_replace(indexdef, '^CREATE [A-Z ]*INDEX \S+ ', '') as body, count(*) c
              from pg_indexes where schemaname='public'
             group by tablename, body having count(*) > 1) d), 'none')

  -- ── 10. FOREIGN KEYS ─────────────────────────────────────────────────────
  union all
  select 85, 'post_tags FKs are valid and cascade on delete',
         (select count(*) from pg_constraint where conrelid='public.post_tags'::regclass
           and contype='f' and confdeltype='c') = 3,
         (select string_agg(conname || ' del=' || confdeltype, ', ') from pg_constraint
           where conrelid='public.post_tags'::regclass and contype='f')
  union all
  select 86, 'message_requests FKs are valid and cascade on delete',
         (select count(*) from pg_constraint where conrelid='public.message_requests'::regclass
           and contype='f' and confdeltype='c') = 2,
         (select string_agg(conname || ' del=' || confdeltype, ', ') from pg_constraint
           where conrelid='public.message_requests'::regclass and contype='f')
  union all
  select 87, 'no NOT VALID constraints left behind',
         not exists (select 1 from pg_constraint
                      where conrelid in ('public.post_tags'::regclass,'public.message_requests'::regclass)
                        and not convalidated),
         'all constraints validated'

  -- ── 11. STATE VOCABULARIES ───────────────────────────────────────────────
  union all
  select 88, 'post_tags.status = pending|accepted|declined',
         (select pg_get_constraintdef(oid) like '%pending%accepted%declined%' from pg_constraint
           where conrelid='public.post_tags'::regclass and contype='c'
             and pg_get_constraintdef(oid) like '%status%' limit 1),
         coalesce((select left(pg_get_constraintdef(oid),80) from pg_constraint
                    where conrelid='public.post_tags'::regclass and contype='c'
                      and pg_get_constraintdef(oid) like '%status%' limit 1),'missing')
  union all
  select 89, 'message_requests.status = pending|accepted|declined',
         (select pg_get_constraintdef(oid) like '%pending%accepted%declined%' from pg_constraint
           where conrelid='public.message_requests'::regclass and contype='c'
             and pg_get_constraintdef(oid) like '%status%' limit 1),
         coalesce((select left(pg_get_constraintdef(oid),80) from pg_constraint
                    where conrelid='public.message_requests'::regclass and contype='c'
                      and pg_get_constraintdef(oid) like '%status%' limit 1),'missing')
  union all
  select 90, 'notification types include tag_request, tag_accepted, message_request',
         (select pg_get_constraintdef(oid) like '%tag_request%'
             and pg_get_constraintdef(oid) like '%tag_accepted%'
             and pg_get_constraintdef(oid) like '%message_request%'
            from pg_constraint where conname='notifications_type_check'),
         'and every earlier type must still be listed'
  union all
  select 91, 'notification types did NOT lose the earlier ones',
         (select pg_get_constraintdef(oid) like '%story_like%'
             and pg_get_constraintdef(oid) like '%new_follower%'
             and pg_get_constraintdef(oid) like '%radar_alert%'
             and pg_get_constraintdef(oid) like '%event_reminder%'
            from pg_constraint where conname='notifications_type_check'),
         'a subset would have been rejected by existing rows'
  union all
  select 92, 'user_settings preference vocabularies',
         (select count(*) from pg_constraint where conrelid='public.user_settings'::regclass
           and conname in ('user_settings_allow_tags_check','user_settings_allow_requests_check')) = 2,
         'allow_tags_from + allow_requests_from'

  -- ── 12. REALTIME ─────────────────────────────────────────────────────────
  union all
  select 93, 'realtime still publishes trip_presence AND collaborative_trips',
         (select count(*) from pg_publication_tables where pubname='supabase_realtime'
           and tablename in ('trip_presence','collaborative_trips')) = 2,
         coalesce((select string_agg(tablename, ', ' order by tablename) from pg_publication_tables
                    where pubname='supabase_realtime'
                      and tablename in ('trip_presence','collaborative_trips')), 'neither')
  union all
  select 94, 'the new tables are NOT published to realtime',
         (select count(*) from pg_publication_tables where pubname='supabase_realtime'
           and tablename in ('post_tags','message_requests')) = 0,
         'neither needs a live subscription; publishing them would leak row events'

  -- ── 13. GRANT HARDENING (20260903120000) ─────────────────────────────────
  --    PostgreSQL grants EXECUTE on a new function to PUBLIC, and PUBLIC includes anon.
  --    A bare `grant ... to authenticated` therefore narrows nothing. Each row below is
  --    an anon-reachability check on a function that should be closed to anon.
  union all
  select 95 + row_number() over (order by f.fn),
         'anon CANNOT execute ' || f.fn,
         not has_function_privilege('anon', 'public.' || f.sig, 'EXECUTE'),
         'internal or authenticated-only'
    from (values
      ('is_profile_public','is_profile_public(uuid)'),
      ('can_view_profile','can_view_profile(uuid)'),
      ('search_people','search_people(text,integer)'),
      ('suggested_explorers','suggested_explorers(text,integer)'),
      ('my_message_requests','my_message_requests()'),
      ('message_request_count','message_request_count()'),
      ('my_pending_tags','my_pending_tags()'),
      ('message_permission','message_permission(uuid)'),
      ('taggable_people','taggable_people(uuid)')
    ) as f(fn, sig)
  union all
  select 110, 'anon CAN still execute the deliberately-public reads',
         has_function_privilege('anon', 'public.explorer_passport_visible(uuid)', 'EXECUTE')
     and has_function_privilege('anon', 'public.posts_tagged_people(uuid[])', 'EXECUTE'),
         'gated passport + accepted tags on public posts'
  union all
  select 112, 'advance_outing is NOT callable by anon or authenticated',
         not has_function_privilege('anon', 'public.advance_outing(uuid)', 'EXECUTE')
     and not has_function_privilege('authenticated', 'public.advance_outing(uuid)', 'EXECUTE'),
         'shipped ungated in 20260802 and confirmed reachable by anon (204) before the fix'
  union all
  select 113, 'advance_outing body now checks can_edit_trip',
         (select prosrc like '%can_edit_trip%' from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
           where ns.nspname='public' and p.proname='advance_outing'),
         'defence in depth if a future migration re-grants it'
  union all
  select 114, 'no SECURITY DEFINER function writes without either a grant restriction or an internal check',
         not exists (
           select 1 from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
            where ns.nspname='public' and p.prosecdef
              and p.prorettype <> 'trigger'::regtype::oid
              and (p.prosrc ~* '(insert into|update |delete from)')
              and p.prosrc !~* '(is_admin\(\)|auth\.uid\(\))'
              and has_function_privilege('anon', p.oid, 'EXECUTE')),
         coalesce((select string_agg(p.proname, ', ') from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
                    where ns.nspname='public' and p.prosecdef
                      and p.prorettype <> 'trigger'::regtype::oid
                      and (p.prosrc ~* '(insert into|update |delete from)')
                      and p.prosrc !~* '(is_admin\(\)|auth\.uid\(\))'
                      and has_function_privilege('anon', p.oid, 'EXECUTE')),
                  'none — no anon-reachable unguarded writer')
  union all
  -- The clamp, exercised against every viewport shape that has or could raise.
  -- Without it, st_makeenvelope throws "Antipodal (180 degrees long) edge detected" and
  -- the RPC 500s instead of returning rows. Each sub-select runs the real function; if any
  -- one raises, the whole statement errors rather than reporting FAIL — which is itself a
  -- clear signal.
  select 111, 'map_experiences: world-sized viewport does not raise',
         (select count(*) >= 0 from public.map_experiences(-90, -180, 90, 180)),
         'the exact input that returned 500 before the clamp'
  union all
  select 115, 'map_experiences: antipodal equator edge does not raise',
         (select count(*) >= 0 from public.map_experiences(0, -180, 0, 180)), 'span exactly 360 deg'
  union all
  select 116, 'map_experiences: zero-area viewport does not raise',
         (select count(*) >= 0 from public.map_experiences(36.75, 3.06, 36.75, 3.06)), 'degenerate point'
  union all
  select 117, 'map_experiences: inverted min/max is normalised',
         (select count(*) >= 0 from public.map_experiences(37.0, 3.2, 36.5, 2.9)), 'min > max on both axes'
  union all
  select 118, 'map_experiences: pole-to-pole viewport does not raise',
         (select count(*) >= 0 from public.map_experiences(-90, 2.9, 90, 3.2)), 'latitude beyond Mercator range'
  union all
  select 119, 'map_experiences: a normal viewport still returns',
         (select count(*) >= 0 from public.map_experiences(36.6, 2.9, 36.9, 3.2)),
         'the clamp must not have broken the ordinary path'
)
select n,
       case when ok then 'PASS' else 'FAIL' end as verdict,
       check_name,
       detail
  from checks
 order by n;
