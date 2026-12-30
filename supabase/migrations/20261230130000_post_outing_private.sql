-- A published post carried the id of the outing (and the stop) it was written from, private ones included. Two
-- people's posts with the same id show they were there together, and anyone could list all the posts of an outing.
-- The link moves to a table of its own that only the author and the people on the outing can read. On the post itself
-- the id stays only while the outing is public, which is all the app uses it for (the "day" under a post); the stop
-- never stays. The app needs no change.
begin;
create table public.post_outings (
  post_id uuid primary key references public.posts(id) on delete cascade,
  trip_id uuid not null references public.collaborative_trips(id) on delete cascade,
  trip_item_id uuid references public.trip_items(id) on delete set null
);
create index post_outings_trip_idx on public.post_outings (trip_id);
create index post_outings_item_idx on public.post_outings (trip_item_id) where trip_item_id is not null;
alter table public.post_outings enable row level security;
revoke all on public.post_outings from public, anon, authenticated;
grant select on public.post_outings to authenticated;
grant all on public.post_outings to service_role;
-- The post itself must be readable too, so blocks and hidden posts keep their effect here.
create policy "post outings: author and people on it" on public.post_outings for select to authenticated using (
  exists (select 1 from public.posts p where p.id = post_outings.post_id and (p.user_id = auth.uid() or private.is_trip_participant(post_outings.trip_id))));

-- An outing the writer may not see is not linked, silently and whatever it is (create_experience_post already did so).
create function private.post_outing_allowed() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.trip_id is not null and coalesce(current_setting('purday.post_outing', true), '') <> 'on' and not exists (
       select 1 from public.collaborative_trips t where t.id = new.trip_id and (t.is_public or public.is_trip_participant(t.id, new.user_id))) then
    new.trip_id := null;
  end if;
  return new;
end $f$;
create trigger trg_posts_outing_allowed before insert or update of trip_id on public.posts for each row execute function private.post_outing_allowed();

create function private.post_outing_keep() returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_public boolean;
begin
  if coalesce(current_setting('purday.post_outing', true), '') = 'on' then return null; end if;
  if new.trip_id is null then
    -- Taken off a public outing by its author. (A private one shows nothing here, so nothing was taken off.)
    if tg_op = 'UPDATE' and old.trip_id is not null then delete from public.post_outings where post_id = new.id; end if;
    return null;
  end if;
  insert into public.post_outings as l (post_id, trip_id, trip_item_id) values (new.id, new.trip_id, new.trip_item_id)
    on conflict (post_id) do update set trip_id = excluded.trip_id,
      trip_item_id = case when l.trip_id = excluded.trip_id then coalesce(excluded.trip_item_id, l.trip_item_id) else excluded.trip_item_id end;
  select is_public into v_public from public.collaborative_trips where id = new.trip_id;
  if not v_public or new.trip_item_id is not null then
    perform set_config('purday.post_outing', 'on', true);
    update public.posts set trip_id = case when v_public then trip_id end, trip_item_id = null where id = new.id;
    perform set_config('purday.post_outing', 'off', true);
  end if;
  return null;
end $f$;
create trigger trg_posts_outing_keep after insert or update of trip_id, trip_item_id on public.posts for each row execute function private.post_outing_keep();

-- Made public: its posts show their day. Made private: they stop.
create function private.trip_posts_follow() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  perform set_config('purday.post_outing', 'on', true);
  update public.posts p set trip_id = case when new.is_public then new.id end from public.post_outings l where l.trip_id = new.id and p.id = l.post_id;
  perform set_config('purday.post_outing', 'off', true);
  return null;
end $f$;
create trigger collaborative_trips_posts_follow after update of is_public on public.collaborative_trips for each row
  when (old.is_public is distinct from new.is_public) execute function private.trip_posts_follow();
revoke all on function private.post_outing_allowed(), private.post_outing_keep(), private.trip_posts_follow() from public;

-- The two functions that need the link read it from its new place, and the surprise check no longer tells a person who
-- is not on an outing that it is a surprise. Each change replaces one exact piece, within a line: production keeps two of
-- these with Windows line endings.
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
  ) v(f, old_text, new_text) loop
    def := pg_get_functiondef(c.f::regprocedure);
    if (length(def) - length(replace(def, c.old_text, ''))) <> length(c.old_text) then raise exception '% is not as expected', c.f; end if;
    execute replace(def, c.old_text, c.new_text);
  end loop;
  perform set_config('check_function_bodies', 'on', true);    -- the finished text is checked
  execute pg_get_functiondef('public.taggable_people(uuid)'::regprocedure);
end $m$;

-- The posts there are: every link is copied first, then private ids and stops leave the posts.
insert into public.post_outings (post_id, trip_id, trip_item_id) select id, trip_id, trip_item_id from public.posts where trip_id is not null;
do $m$ begin
  perform set_config('purday.post_outing', 'on', true);
  update public.posts p set trip_id = case when t.is_public then p.trip_id end, trip_item_id = null
    from public.collaborative_trips t where t.id = p.trip_id and (not t.is_public or p.trip_item_id is not null);
  perform set_config('purday.post_outing', 'off', true);
end $m$;
commit;
