-- Puts every outing id and stop back on its post, posts written since included, then the functions as they were on
-- 30 December 2026, and removes the table. This reopens what the migration closes.
begin;
drop trigger collaborative_trips_posts_follow on public.collaborative_trips;
drop trigger trg_posts_outing_keep on public.posts;
drop trigger trg_posts_outing_allowed on public.posts;
do $m$
declare c record; def text;
begin
  perform set_config('check_function_bodies', 'off', true);   -- one function changes in two steps
  for c in select * from (values
    ('public.taggable_people(uuid)', 'select p.id, p.user_id, p.trip_id from public.posts p',
     'select p.id, p.user_id, l.trip_id from public.posts p join public.post_outings l on l.post_id = p.id'),
    ('public.taggable_people(uuid)', 'public.is_trip_participant(p.trip_id, auth.uid())', 'public.is_trip_participant(l.trip_id, auth.uid())'),
    ('public.tag_person_in_post(uuid,uuid,integer)', 'select p.user_id, p.trip_id into v_author, v_trip from public.posts p where p.id = p_post;',
     'select p.user_id, l.trip_id into v_author, v_trip from public.posts p left join public.post_outings l on l.post_id = p.id where p.id = p_post;'),
    ('public.guard_post_surprise()', 'where t.is_surprise', 'where t.is_surprise and public.is_trip_participant(t.id, new.user_id)')
  ) v(f, new_text, old_text) loop
    def := pg_get_functiondef(c.f::regprocedure);
    if (length(def) - length(replace(def, c.old_text, ''))) <> length(c.old_text) then raise exception '% is not as expected', c.f; end if;
    execute replace(def, c.old_text, c.new_text);
  end loop;
  perform set_config('check_function_bodies', 'on', true);    -- the finished text is checked
  execute pg_get_functiondef('public.taggable_people(uuid)'::regprocedure);
end $m$;
-- The posts' own checks are about people writing, not about putting back what was there (an author may have left since).
alter table public.posts disable trigger trg_posts_guard_trip_item;
alter table public.posts disable trigger trg_posts_guard_surprise;
update public.posts p set trip_id = l.trip_id, trip_item_id = l.trip_item_id from public.post_outings l where l.post_id = p.id;
alter table public.posts enable trigger trg_posts_guard_trip_item;
alter table public.posts enable trigger trg_posts_guard_surprise;
drop table public.post_outings;
drop function private.trip_posts_follow(), private.post_outing_keep(), private.post_outing_allowed();
commit;
