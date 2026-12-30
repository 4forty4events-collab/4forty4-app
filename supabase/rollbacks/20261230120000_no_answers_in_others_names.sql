-- Takes the first check away and gives the two rights back, as on 30 December 2026. This reopens what the migration closes.
begin;
do $m$ declare t text; begin
  foreach t in array array['direct_messages','group_messages','trip_messages','follows','post_likes','post_comments','story_likes','posts'] loop
    execute format('drop trigger a_own_name_first on public.%I', t); end loop; end $m$;
drop function private.own_name_first();
grant insert on public.message_requests, public.post_tags to anon, authenticated;
commit;
